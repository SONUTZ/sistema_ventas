import type {Snapshot,Principal} from '../shared/types';
import type {DraftPayload,PendingDraft} from '../shared/offline';
import {request} from './api';

const DATABASE='sv-local-orders-v1',STORE='entries',CACHE='catalog-snapshot';
const event=()=>window.dispatchEvent(new Event('sv-offline-updated'));
let opening:Promise<IDBDatabase>|undefined;
function database():Promise<IDBDatabase>{
 if(!('indexedDB' in window))return Promise.reject(Error('Este navegador no permite guardar pedidos sin conexión.'));
 if(!opening)opening=new Promise((resolve,reject)=>{
  const open=indexedDB.open(DATABASE,1);
  open.onupgradeneeded=()=>open.result.createObjectStore(STORE,{keyPath:'id'});
  open.onsuccess=()=>{open.result.onversionchange=()=>{open.result.close();opening=undefined;};resolve(open.result);};
  open.onerror=()=>{opening=undefined;reject(Error('No se pudo abrir el almacenamiento local.'));};
  open.onblocked=()=>{opening=undefined;reject(Error('Cierra otras pestañas antiguas para habilitar el almacenamiento.'));};
 });
 return opening;
}
async function write(id:string,value:unknown,remove=false){
 const db=await database();
 await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite');
  if(remove)tx.objectStore(STORE).delete(id);else tx.objectStore(STORE).put({id,value});
  tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(Error('El pedido no se guardó. Revisa el espacio o los permisos del navegador.'));
 });
}
async function entries():Promise<{id:string;value:any}[]>{
 const db=await database();
 return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),req=tx.objectStore(STORE).getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error('No se pudieron leer los pedidos de este equipo.'));});
}
export async function cacheSnapshot(snapshot:Snapshot){
 if(snapshot.user.role==='provider'){await clearCachedSnapshot();return;}
 // Never cache tokens, passwords, sales history, customer records or the central replica.
 const safe={...snapshot,sales:[],centralSales:[],audit:[],outbox:[],sync:{...snapshot.sync,pending:0,errors:0,synced:0}};
 await write(CACHE,{snapshot:safe,expiresAt:Date.now()+4*3600000,savedAt:new Date().toISOString()});
}
export async function cachedSnapshot():Promise<Snapshot|null>{
 try{const item=(await entries()).find(x=>x.id===CACHE)?.value;return item?.expiresAt>Date.now()?item.snapshot:null;}catch{return null;}
}
export async function clearCachedSnapshot(){try{await write(CACHE,null,true);}catch{/* Closing the session still clears React state. */}}
export async function localDrafts(user:Principal):Promise<PendingDraft[]>{
 return (await entries()).filter(x=>x.id.startsWith('draft:')&&x.value.userId===user.id&&x.value.tenantId===user.tenantId).map(x=>x.value).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
}
export async function saveLocalDraft(user:Principal,payload:DraftPayload){
 if(!user.tenantId||user.role==='provider')throw Error('Usa una cuenta del negocio para preparar pedidos.');
 const value:PendingDraft={key:payload.key,userId:user.id,tenantId:user.tenantId,payload,createdAt:payload.clientCreatedAt,status:'local'};
 await write('draft:'+payload.key,value);event();
}
export async function removeLocalDraft(user:Principal,key:string){
 const draft=(await localDrafts(user)).find(d=>d.key===key);
 if(!draft)throw Error('Pedido no disponible para este usuario.');
 await write('draft:'+key,null,true);event();
}
let syncing=false;
export async function syncLocalDrafts(user:Principal){
 if(syncing||user.role==='provider')return;
 syncing=true;
 try{
  for(const draft of await localDrafts(user)){
   if(draft.status==='review')continue;
   try{
    const ack=await request<{order:PendingDraft}>('/offline-orders',draft.payload);
    if(ack.order?.key!==draft.key||ack.order?.tenantId!==draft.tenantId)throw Error('El coordinador no confirmó la identidad del pedido.');
    // Remove local customer data only after the server has durably acknowledged the same key.
    await write('draft:'+draft.key,null,true);event();
   }catch(error:any){
    if(error.status===401||error.status===403)break;
    if(!error.status||error.status>=500)break;
    await write('draft:'+draft.key,{...draft,status:'review',error:error.message});event();
   }
  }
 }finally{syncing=false;}
}
export function createKey(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');}

export async function registerOfflineShell(){
 if(!window.isSecureContext||!('serviceWorker' in navigator))return;
 try{await navigator.serviceWorker.register('/sw.js',{scope:'/'});}catch{/* The pending-orders panel reports readiness; online use stays available. */}
}
