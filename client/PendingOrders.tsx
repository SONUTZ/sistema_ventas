import React,{useCallback,useEffect,useState} from 'react';
import {Download,RefreshCw,ShoppingBag} from 'lucide-react';
import type {Snapshot} from '../shared/types';
import type {PendingDraft} from '../shared/offline';
import {request} from './api';
import {localDrafts,removeLocalDraft,syncLocalDrafts} from './offline';
const money=(value:number)=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(value/100);
export function PendingOrders({snapshot,available,onResume}:{snapshot:Snapshot;available:boolean;onResume:(draft:PendingDraft)=>void}){
 const [local,setLocal]=useState<PendingDraft[]>([]),[remote,setRemote]=useState<PendingDraft[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false);
 const load=useCallback(async()=>{
  try{setLocal(await localDrafts(snapshot.user));
   if(available){const result=await request<{orders:PendingDraft[]}>('/offline-orders');setRemote(result.orders);}
   else setRemote([]);
   setError('');
  }catch(e:any){setError(e.message);}
 },[snapshot.user.id,available]);
 useEffect(()=>{void load();const handler=()=>void load();window.addEventListener('sv-offline-updated',handler);return()=>window.removeEventListener('sv-offline-updated',handler);},[load]);
 useEffect(()=>{let alive=true;if('serviceWorker' in navigator&&window.isSecureContext)void navigator.serviceWorker.getRegistration('/').then(r=>{if(alive)setReady(!!r?.active);});return()=>{alive=false;};},[]);
 async function sync(){setBusy(true);try{await syncLocalDrafts(snapshot.user);await load();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 function exportLocal(){const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,orders:local},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='pedidos_pendientes_equipo.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const combined=[...local,...remote.filter(r=>!local.some(l=>l.key===r.key))];
 return <section className="panel offline-orders"><div className="panel-title"><div><h2>Pedidos pendientes</h2><p>Guardarlos no registra cobros ni reserva existencias.</p></div><ShoppingBag/></div>
  <div className="offline-toolbar"><button className="btn secondary" disabled={!available||busy} onClick={()=>void sync()}><RefreshCw size={16}/>{busy?'Sincronizando…':'Enviar pendientes'}</button><button className="btn secondary" disabled={!local.length} onClick={exportLocal}><Download size={16}/>Respaldar pedidos de este equipo</button><span>{ready?'Interfaz preparada para abrir sin red.':!window.isSecureContext?'Apertura sin red requiere HTTPS o localhost.':'Preparando apertura sin red; deja que termine la primera carga.'}</span></div>
  {error&&<p className="form-error" role="alert">{error}</p>}
  <div className="table-scroll"><table><thead><tr><th>Pedido / comprador</th><th>Caja</th><th>Importe referencial</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{combined.map(d=>{
   const localOnly=local.some(l=>l.key===d.key),total=d.payload.lines.reduce((n,l)=>n+l.quantity*l.observedUnitPrice,0);
   return <tr key={d.key}><td><strong>{d.payload.order.buyerName||'Mostrador sin identificar'}</strong><small>{d.key.slice(0,12)}</small><small>{new Date(d.createdAt).toLocaleString('es-PE')}</small>{d.error&&<small className="form-error">{d.error}</small>}</td><td>{snapshot.registers.find(r=>r.id===d.payload.registerId)?.name||d.payload.registerId}</td><td>{money(total)}<small>Se recalcula al cobrar</small></td><td><span className={'status '+(d.status==='converted'?'green':d.status==='review'?'red':'amber')}>{d.status==='converted'?'Convertido en venta':localOnly?d.status==='review'?'Requiere revisión':'Guardado en este equipo':'Recibido · por revisar'}</span></td><td>{!localOnly&&d.status==='pending'&&<button className="text-btn" disabled={!available} onClick={()=>onResume(d)}>Revisar en carrito</button>}{localOnly&&<button className="text-btn" onClick={async()=>{if(window.confirm('¿Descartar este pedido pendiente de este equipo?')){await removeLocalDraft(snapshot.user,d.key);await load();}}}>Descartar pedido</button>}</td></tr>;
  })}</tbody></table>{!combined.length&&<div className="empty compact"><ShoppingBag/><h3>No hay pedidos pendientes.</h3><p>En Punto de venta, agrega productos y pulsa Guardar pedido pendiente.</p></div>}</div>
  <p className="offline-explanation">El catálogo guardado puede tener precios o stock desactualizados. Los pedidos se envían al reconectar con la misma cuenta. Para cobrar, revisa el carrito con Django conectado. El respaldo descargado contiene los datos de contacto que hayas ingresado.</p>
 </section>;
}
