import {demoPrincipal} from './demoProfiles';
import type {Snapshot, Sale} from '../shared/types';
import {BASE_PRODUCTS} from '../shared/catalog';
import {emptyOrder} from '../shared/florist';

// Vercel builds a separate, read-only showcase. Never connects to a user's LAN or SQLite.
export const publicPreview = (import.meta as ImportMeta & {env:Record<string,string>}).env.VITE_PUBLIC_PREVIEW === 'true';
let user=demoPrincipal('admin.sol@demo.local');
let entered = false;
const products=BASE_PRODUCTS.map(([name,category,price,stock,unit,icon],i)=>({id:`sol-f${i+1}`,tenantId:'sol',sku:`FL-${String(i+1).padStart(3,'0')}`,barcode:`FLOR-${String(i+1).padStart(3,'0')}`,name,category,price,stock,lowStock:5,unit,icon}));
const examples:Sale[]=[
 {id:'public-example-sale-1',tenantId:'sol',registerId:'sol-1',operatorId:user.id,operatorName:'Equipo de ejemplo',number:'01-000003',createdAt:'2026-12-10T16:15:00Z',payment:'cash',status:'completed',total:6500,received:7000,change:500,version:1,syncStatus:'pending',lines:[{productId:'sol-f5',quantity:1,name:'Ramo de rosas clásico',unitPrice:6500,lineTotal:6500}],order:{...emptyOrder(),fulfillment:'delivery',buyerName:'Cliente de ejemplo A',buyerPhone:'999000111',recipientName:'Destinataria de ejemplo',recipientPhone:'999000222',address:'Dirección ficticia para demostración',scheduledDate:'2026-12-11',scheduledTime:'15:00',occasion:'Cumpleaños',dedication:'¡Feliz cumpleaños!'}},
 {id:'public-example-sale-2',tenantId:'sol',registerId:'sol-2',operatorId:user.id,operatorName:'Equipo de ejemplo',number:'02-000001',createdAt:'2026-12-10T15:00:00Z',payment:'transfer',status:'completed',total:5500,received:5500,change:0,version:1,syncStatus:'synced',lines:[{productId:'sol-f6',quantity:1,name:'Ramo de girasoles',unitPrice:5500,lineTotal:5500}],order:{...emptyOrder(),fulfillment:'pickup',buyerName:'Cliente de ejemplo B',buyerPhone:'999000333',scheduledDate:'2026-12-11',scheduledTime:'11:00',occasion:'Agradecimiento'}},
 {id:'public-example-sale-3',tenantId:'sol',registerId:'sol-1',operatorId:user.id,operatorName:'Equipo de ejemplo',number:'01-000002',createdAt:'2026-12-10T14:00:00Z',payment:'cash',status:'completed',total:1350,received:2000,change:650,version:1,syncStatus:'synced',lines:[{productId:'sol-f1',quantity:3,name:'Rosa roja · tallo',unitPrice:450,lineTotal:1350}],order:emptyOrder()},
];
// Show inventory after the illustrative active sales.
for(const sale of examples) for(const line of sale.lines) products.find(p=>p.id===line.productId)!.stock-=line.quantity;
export async function previewRequest<T>(path:string,body?:unknown):Promise<T> {
 if(path==='/login'){const email=body&&typeof body==='object'?'email' in body?body.email:undefined:undefined;user=demoPrincipal(email??'admin.sol@demo.local');entered=true;return {user:structuredClone(user)} as T;}
 if(path==='/logout'){entered=false;return {ok:true} as T;}
 if(!entered)throw Object.assign(Error('Explora la vista pública de demostración.'),{status:401});
 if(path==='/offline-orders'&&body===undefined)return {orders:[]} as T;
 if(path.startsWith('/snapshot') && body===undefined){
  const requested=new URLSearchParams(path.split('?')[1]||'').get('tenant');
  if(requested&&requested!=='sol')throw Object.assign(Error('Negocio no disponible en esta demo.'),{status:403});
  const snapshot:Snapshot={issuer:null,user,tenants:[{id:'sol',name:'Florería El Sol',category:'Florería · ejemplo ficticio',status:'active'}],tenant:{id:'sol',name:'Florería El Sol',category:'Florería · ejemplo ficticio',status:'active'},registers:[{id:'sol-1',tenantId:'sol',name:'Caja 01'},{id:'sol-2',tenantId:'sol',name:'Caja 02'}],products,sales:examples,centralSales:examples.filter(s=>s.syncStatus==='synced'),sync:{enabled:true,pending:1,errors:0,synced:2,lastSync:'2026-12-10T15:00:00Z',lastError:null,centralReachable:null},audit:[],outbox:examples.map((s,i)=>({id:i+1,tenantId:'sol',entityId:s.id,version:1,status:s.syncStatus!,attempts:s.syncStatus==='synced'?1:0,error:null,createdAt:s.createdAt}))};
  if(user.role==='cashier')snapshot.registers=snapshot.registers.filter(register=>register.id===user.registerId);
  if(user.role==='provider'&&!requested){snapshot.tenant=null;snapshot.products=[];snapshot.registers=[];}
  return structuredClone(snapshot) as T;
 }
 throw Error('Vista pública de consulta. Los cobros y cambios de inventario requieren la instalación local.');
}
