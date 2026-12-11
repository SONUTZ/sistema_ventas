import {emptyOrder} from '../shared/florist.js';
import {emptyIssuer,emptyBilling} from '../shared/billing.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {Server} from 'node:http';
import {Store,DEMO_PASSWORD} from '../server/core.js';
import {Central,signature} from '../server/central.js';
import {Synchronizer} from '../server/sync.js';
import {coordinatorServer} from '../server/http.js';
const listen=(s:Server)=>new Promise<string>(resolve=>s.listen(0,'127.0.0.1',()=>resolve(`http://127.0.0.1:${(s.address() as any).port}`)));
const close=(s:Server)=>new Promise<void>(resolve=>{s.close(()=>resolve());s.closeAllConnections();});
async function setup(){const store=new Store(':memory:'),keys={sol:'test-sol-key',norte:'test-norte-key'},central=new Central(':memory:',keys),cs=central.server(),centralURL=await listen(cs),sync=new Synchronizer(store,centralURL,keys),server=coordinatorServer(store,sync,process.cwd()+'/dist'),url=await listen(server);async function api(path:string,body?:unknown,cookie='',headers:Record<string,string>={}){const response=await fetch(url+'/api'+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),Cookie:cookie,...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json() as any,cookie:response.headers.get('set-cookie')?.split(';')[0]||''};}const login=async(email:string)=>await api('/login',{email,password:DEMO_PASSWORD});async function done(){sync.stop();await close(server);await close(cs);store.close();central.close();}return {store,central,sync,cs,server,url,centralURL,keys,api,login,done};}
const saleBody=(registerId='sol-1',product='sol-f1')=>({key:randomUUID(),registerId,lines:[{productId:product,quantity:1}],payment:'cash',received:product.endsWith('-f12')?20000:10000,order:emptyOrder()});
test('HTTP: sesión, aislamiento por negocio, permisos y cookie HttpOnly',async()=>{const f=await setup();try{assert.equal((await f.api('/snapshot')).status,401);const sol=await f.login('admin.sol@demo.local'),norte=await f.login('admin.norte@demo.local');assert.equal(sol.status,200);assert.ok(sol.cookie.startsWith('sv_session='));assert.equal((await f.api('/snapshot?tenant=norte',undefined,sol.cookie)).status,403);const view=await f.api('/snapshot',undefined,norte.cookie);assert.ok(view.data.products.every((p:any)=>p.tenantId==='norte'));assert.ok(!JSON.stringify(view.data).includes('password_hash'));const cashier=await f.login('caja1.sol@demo.local');assert.equal((await f.api('/stock',{id:'sol-f1',delta:1,reason:'Prueba de permiso'},cashier.cookie)).status,403);assert.equal((await f.api('/snapshot',undefined,cashier.cookie)).data.registers.length,1);}finally{await f.done();}});
test('HTTP: dos cajas intentan vender simultáneamente la última unidad',async()=>{const f=await setup();try{const a=await f.login('caja1.sol@demo.local'),b=await f.login('caja2.sol@demo.local');const results=await Promise.all([f.api('/sales',saleBody('sol-1','sol-f12'),a.cookie),f.api('/sales',saleBody('sol-2','sol-f12'),b.cookie)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(f.store.products('sol').at(-1)!.stock,0);assert.equal(f.store.sales('sol').length,1);}finally{await f.done();}});
test('HTTP: el corte simulado permite vender, luego sincroniza sin duplicados',async()=>{const f=await setup();try{const provider=await f.login('proveedor@demo.local'),cashier=await f.login('caja1.sol@demo.local');assert.equal((await f.api('/sync/connection',{enabled:false},provider.cookie)).status,200);const body=saleBody(),a=await f.api('/sales',body,cashier.cookie),b=await f.api('/sales',body,cashier.cookie);assert.equal(a.data.sale.id,b.data.sale.id);assert.equal(f.store.syncSummary().pending,1);assert.equal(f.central.sales('sol').length,0);await f.sync.sync();assert.equal(f.central.sales('sol').length,0);f.store.setting('sync_enabled','true');await f.sync.sync();await f.sync.sync();assert.equal(f.central.sales('sol').length,1);assert.equal(f.store.syncSummary().pending,0);assert.equal(f.store.syncSummary().synced,1);}finally{await f.done();}});
test('HTTP: caída real del central conserva ventas y registra el fallo de envío',async()=>{const f=await setup();try{await close(f.cs);const admin=await f.login('admin.sol@demo.local');const r=await f.api('/sales',saleBody(),admin.cookie);assert.equal(r.status,200);await f.sync.sync();assert.equal(f.store.sales('sol').length,1);assert.equal(f.store.syncSummary().pending,1);assert.equal(f.store.syncSummary().errors,1);const replacement=f.central.server();try{f.sync.url=await listen(replacement);await f.sync.sync();assert.equal(f.store.syncSummary().pending,0);assert.equal(f.central.sales('sol').length,1);}finally{await close(replacement);}}finally{await f.done();}});
test('HTTP: respuesta perdida después de recibir el evento no duplica la venta central',async()=>{const f=await setup();try{const admin=f.store.login('admin.sol@demo.local',DEMO_PASSWORD).user;f.store.checkout(admin,saleBody() as any);const event=f.store.db.prepare('SELECT payload FROM outbox').get()!;f.central.accept('sol',JSON.parse(event.payload as string));assert.equal(f.store.syncSummary().pending,1);await f.sync.sync();assert.equal(f.central.sales('sol').length,1);assert.equal(f.store.syncSummary().pending,0);}finally{await f.done();}});
test('HTTP: autenticación de sincronización y origen de escrituras se comprueban',async()=>{const f=await setup();try{const bad=await fetch(f.centralURL+'/events',{method:'POST',body:'{}'});assert.equal(bad.status,401);const admin=await f.login('admin.sol@demo.local');const blocked=await f.api('/sales',saleBody(),admin.cookie,{Origin:'https://otro-sitio.invalid'});assert.equal(blocked.status,403);assert.equal(f.store.sales('sol').length,0);}finally{await f.done();}});
test('HTTP: el usuario de un negocio pausado puede cerrar sesión',async()=>{const f=await setup();try{const admin=await f.login('admin.sol@demo.local'),provider=f.store.login('proveedor@demo.local',DEMO_PASSWORD).user;f.store.toggleTenant(provider,'sol','paused');assert.equal((await f.api('/snapshot',undefined,admin.cookie)).status,403);assert.equal((await f.api('/logout',{},admin.cookie)).status,200);}finally{await f.done();}});

test('HTTP: los campos del delivery se validan en el servidor y se replican con evidencia',async()=>{
 const f=await setup();try{
  const admin=await f.login('admin.sol@demo.local');
  const body={...saleBody(),order:{...emptyOrder(),fulfillment:'delivery',buyerName:'Comprador ficticio',buyerPhone:'999111222',recipientName:'Destinatario ficticio',recipientPhone:'999222333',address:'Calle ficticia 123',scheduledDate:'2026-12-20',scheduledTime:'15:00',dedication:'Un detalle para ti'}};
  const bad=await f.api('/sales',{...body,order:{...body.order,address:''}},admin.cookie);
  assert.equal(bad.status,400);assert.equal(f.store.sales('sol').length,0);
  const saved=await f.api('/sales',body,admin.cookie);assert.equal(saved.status,200);
  const view=await f.api('/snapshot',undefined,admin.cookie);
  assert.deepEqual(view.data.sales[0].order,body.order);
  await f.sync.sync();assert.deepEqual(f.central.sales('sol')[0].order,body.order);
 }finally{await f.done();}
});

test('HTTP: emisor protegido por rol, cliente y comprobante guardados por el servidor',async()=>{
 const f=await setup();try{
  const admin=await f.login('admin.sol@demo.local'),cashier=await f.login('caja1.sol@demo.local'),norte=await f.login('admin.norte@demo.local');
  const issuer={...emptyIssuer(),legalName:'Emisor de prueba',ruc:'20000000001',address:'Dirección ficticia 100'};
  assert.equal((await f.api('/issuer',issuer,cashier.cookie)).status,403);
  assert.equal((await f.api('/issuer',{...issuer,ruc:'123'},admin.cookie)).status,400);
  assert.equal((await f.api('/issuer',issuer,admin.cookie)).status,200);
  assert.equal((await f.api('/snapshot',undefined,norte.cookie)).data.issuer,null);
  const billing={...emptyBilling(),kind:'factura',identityKind:'ruc',identifyBuyer:true,identityNumber:'20000000002',customerName:'Cliente de prueba',customerAddress:'Dirección ficticia 200'};
  const bad=await f.api('/sales',{...saleBody(),billing:{...billing,customerName:''}},cashier.cookie);assert.equal(bad.status,400);
  const saved=await f.api('/sales',{...saleBody(),billing},cashier.cookie);assert.equal(saved.status,200);assert.equal(saved.data.sale.billing.status,'draft');
  await f.sync.sync();assert.deepEqual(f.central.sales('sol')[0].billing,saved.data.sale.billing);
 }finally{await f.done();}
});

test('HTTP: dos cajas obtienen números internos distintos para el mismo tipo de documento',async()=>{
 const f=await setup();try{
  const a=await f.login('caja1.sol@demo.local'),b=await f.login('caja2.sol@demo.local');
  const results=await Promise.all([f.api('/sales',{...saleBody('sol-1'),billing:emptyBilling()},a.cookie),f.api('/sales',{...saleBody('sol-2'),billing:emptyBilling()},b.cookie)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(new Set(results.map(r=>r.data.sale.billing.number)).size,2);
  assert.deepEqual(results.map(r=>r.data.sale.billing.number).sort(),['DEMO-T001-00000001','DEMO-T001-00000002']);
 }finally{await f.done();}
});
