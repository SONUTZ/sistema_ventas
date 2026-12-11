import {emptyOrder,parseFloristOrder} from '../shared/florist.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store,DEMO_PASSWORD,AppError} from '../server/core.js';
import {Central} from '../server/central.js';
const fixture=()=>{const store=new Store(':memory:');return {store,admin:store.login('admin.sol@demo.local',DEMO_PASSWORD).user,cashier:store.login('caja1.sol@demo.local',DEMO_PASSWORD).user,provider:store.login('proveedor@demo.local',DEMO_PASSWORD).user};};
const input=(product='sol-f1',qty=1)=>({key:randomUUID(),registerId:'sol-1',payment:'cash' as const,received:product.endsWith('-f12')?20000:10000,order:emptyOrder(),lines:[{productId:product,quantity:qty}]});
const fails=(fn:()=>unknown,status:number)=>assert.throws(fn,(e:any)=>e instanceof AppError&&e.status===status);
test('Una venta usa precios del servidor y confirma stock, ticket y evento juntos',()=>{const {store,admin}=fixture();try{const data=input();(data.lines[0] as any).price=1;const sale=store.checkout(admin,data);assert.equal(sale.total,450);assert.equal(sale.change,9550);assert.equal(sale.number,'01-000001');assert.equal(store.products('sol')[0].stock,35);assert.equal(store.outbox('sol').length,1);}finally{store.close();}});
test('Reintentar una operación devuelve la venta original y no descuenta otra vez',()=>{const {store,admin}=fixture();try{const request=input(),a=store.checkout(admin,request),b=store.checkout(admin,request);assert.equal(a.id,b.id);assert.equal(store.products('sol')[0].stock,35);assert.equal(store.sales('sol').length,1);assert.equal(store.outbox('sol').length,1);fails(()=>store.checkout(admin,{...request,lines:[{productId:'sol-f1',quantity:2}]}),409);}finally{store.close();}});
test('Falta de efectivo y falta de stock revierten íntegramente la venta',()=>{const {store,admin}=fixture();try{fails(()=>store.checkout(admin,{...input(),received:100}),400);const r=input();r.lines.push({productId:'sol-f12',quantity:2});fails(()=>store.checkout(admin,r),409);assert.equal(store.products('sol')[0].stock,36);assert.equal(store.sales('sol').length,0);assert.equal(store.outbox('sol').length,0);assert.equal(store.checkout(admin,input()).number,'01-000001');}finally{store.close();}});
test('La última unidad puede venderse una sola vez en el coordinador',()=>{const {store,admin}=fixture();try{store.checkout(admin,input('sol-f12'));fails(()=>store.checkout(admin,{...input('sol-f12'),registerId:'sol-2'}),409);assert.equal(store.products('sol').at(-1)!.stock,0);assert.equal(store.sales('sol').length,1);}finally{store.close();}});
test('El servidor rechaza productos y cajas de otro negocio',()=>{const {store,admin}=fixture();try{fails(()=>store.checkout(admin,input('norte-f1')),403);fails(()=>store.checkout(admin,{...input(),registerId:'norte-1'}),403);fails(()=>store.scope(admin,'norte'),403);const norte=store.login('admin.norte@demo.local',DEMO_PASSWORD).user;fails(()=>store.sale(store.checkout(admin,input()).id,norte.tenantId),404);assert.equal(store.products('norte')[0].stock,44);}finally{store.close();}});
test('Un cajero solo puede usar su caja; proveedor no puede cobrar',()=>{const {store,cashier,provider}=fixture();try{fails(()=>store.checkout(cashier,{...input(),registerId:'sol-2'}),403);fails(()=>store.checkout(provider,input()),403);assert.equal(store.checkout(cashier,input()).registerId,'sol-1');}finally{store.close();}});
test('Anular devuelve stock una vez y mantiene la venta y dos versiones',()=>{const {store,admin,cashier}=fixture();try{const sale=store.checkout(admin,input());fails(()=>store.voidSale(cashier,sale.id,'Error de prueba'),403);store.voidSale(admin,sale.id,'Devolución de prueba');store.voidSale(admin,sale.id,'Reintento de anulación');assert.equal(store.products('sol')[0].stock,36);assert.equal(store.sale(sale.id).version,2);assert.equal(store.sale(sale.id).status,'voided');assert.equal(store.sales('sol').length,1);assert.equal(store.outbox('sol').length,2);}finally{store.close();}});
test('Ajustes con motivo no permiten inventario negativo ni acceso de cajero',()=>{const {store,admin,cashier}=fixture();try{fails(()=>store.adjustStock(cashier,'sol-f1',1,'Ingreso de prueba'),403);fails(()=>store.adjustStock(admin,'sol-f1',-37,'Inventario de prueba'),409);fails(()=>store.adjustStock(admin,'sol-f1',1,'x'),400);store.adjustStock(admin,'sol-f1',10,'Ingreso de mercadería');assert.equal(store.products('sol')[0].stock,46);assert.ok(store.audits('sol').some(a=>a.action==='stock_adjusted'));}finally{store.close();}});
test('Pausar un negocio bloquea sus sesiones y su acceso sin afectar al otro',()=>{const {store,admin,provider}=fixture();try{const session=store.login('caja1.sol@demo.local',DEMO_PASSWORD);fails(()=>store.toggleTenant(admin,'norte','paused'),403);store.toggleTenant(provider,'sol','paused');fails(()=>store.authenticate(session.token),403);fails(()=>store.login('admin.sol@demo.local',DEMO_PASSWORD),403);assert.equal(store.login('admin.norte@demo.local',DEMO_PASSWORD).user.tenantId,'norte');store.toggleTenant(provider,'sol','active');assert.equal(store.authenticate(session.token).tenantId,'sol');}finally{store.close();}});
test('Los datos persisten al cerrar y volver a abrir la base',()=>{const path=join(mkdtempSync(join(tmpdir(),'sv-persist-')),'coordinator.sqlite');let store=new Store(path);const admin=store.login('admin.sol@demo.local',DEMO_PASSWORD).user,request=input(),sale=store.checkout(admin,request);store.close();store=new Store(path);try{assert.equal(store.sale(sale.id).total,450);assert.equal(store.products('sol')[0].stock,35);assert.equal(store.outbox('sol').length,1);assert.equal(store.checkout(admin,request).id,sale.id);}finally{store.close();}});
test('El central deduplica eventos, detecta alteraciones y conserva la revisión más nueva',()=>{const {store,admin}=fixture(),central=new Central(':memory:',{sol:'demo-key',norte:'demo-key2'});try{const sale=store.checkout(admin,input()),v1=JSON.parse(store.db.prepare('SELECT payload FROM outbox WHERE version=1').get()!.payload as string);assert.equal(central.accept('sol',v1).duplicate,false);assert.equal(central.accept('sol',v1).duplicate,true);fails(()=>central.accept('norte',v1),400);fails(()=>central.accept('sol',{...v1,received:20000}),409);store.voidSale(admin,sale.id,'Anulación de prueba');const v2=JSON.parse(store.db.prepare('SELECT payload FROM outbox WHERE version=2').get()!.payload as string);central.accept('sol',v2);central.accept('sol',v1);assert.equal(central.sales('sol').length,1);assert.equal(central.sales('sol')[0].status,'voided');assert.equal(central.sales('norte').length,0);}finally{central.close();store.close();}});
test('Se rechazan cantidades fraccionarias, líneas repetidas y estructuras inválidas',()=>{const {store,admin}=fixture();try{fails(()=>store.checkout(admin,input('sol-f1',.5)),400);const r=input();r.lines.push({...r.lines[0]});fails(()=>store.checkout(admin,r),400);fails(()=>store.checkout(admin,{...input(),lines:[null]} as any),400);fails(()=>store.checkout(admin,{...input(),registerId:{}} as any),400);assert.equal(store.sales('sol').length,0);}finally{store.close();}});

test('Un delivery incompleto no cobra ni descuenta stock; el mostrador permite anonimato',()=>{
 const {store,admin}=fixture();
 try {
  fails(()=>store.checkout(admin,{...input(),order:{...emptyOrder(),fulfillment:'delivery'}}),400);
  fails(()=>store.checkout(admin,{...input(),order:undefined} as any),400);
  assert.equal(store.sales('sol').length,0);
  assert.equal(store.products('sol')[0].stock,36);
  assert.equal(store.outbox('sol').length,0);
  assert.equal(store.checkout(admin,input()).order!.buyerName,'');
 }finally{store.close();}
});

test('El pedido se guarda con la venta, forma parte de la idempotencia y llega al central',()=>{
 const {store,admin}=fixture(),central=new Central(':memory:',{sol:'key'});
 try {
  const request={...input(),order:{...emptyOrder(),fulfillment:'delivery' as const,buyerName:'Cliente ficticio',buyerPhone:'+51 999 123 456',recipientName:'Destinataria ficticia',recipientPhone:'999111222',address:'Dirección de prueba 123',scheduledDate:'2026-12-20',scheduledTime:'14:30',occasion:'Aniversario',dedication:'Primera línea\nSegunda línea'}};
  const sale=store.checkout(admin,request);
  assert.deepEqual(store.sale(sale.id).order,request.order);
  assert.equal(store.checkout(admin,request).id,sale.id);
  fails(()=>store.checkout(admin,{...request,order:{...request.order,address:'Otra dirección 456'}}),409);
  const payload=JSON.parse(store.db.prepare('SELECT payload FROM outbox WHERE entity_id=?').get(sale.id)!.payload as string);
  central.accept('sol',payload);
  assert.deepEqual(central.sales('sol')[0].order,request.order);
  const voided=store.voidSale(admin,sale.id,'Cancelación de pedido ficticio');
  assert.deepEqual(voided.order,request.order);
 }finally{central.close();store.close();}
});

test('La programación valida calendario, hora, longitud y tipo de campos',()=>{
 const pickup={...emptyOrder(),fulfillment:'pickup' as const,buyerName:'Contacto ficticio',buyerPhone:'999000111',scheduledDate:'2026-12-20',scheduledTime:'11:00'};
 assert.equal(parseFloristOrder(pickup).fulfillment,'pickup');
 for(const invalid of [{scheduledDate:'2026-02-30'},{scheduledTime:'24:01'},{buyerPhone:'abc'},{dedication:'x'.repeat(501)},{buyerName:{}},{address:'Dirección en un recojo'}])
  assert.throws(()=>parseFloristOrder({...pickup,...invalid}));
 assert.throws(()=>parseFloristOrder({...emptyOrder(),scheduledDate:'2026-12-20'}));
 assert.throws(()=>parseFloristOrder({...pickup,buyerName:'Fórmula\u0000'}));
});

test('La migración archiva el catálogo anterior sin borrar stock, ventas ni eventos',()=>{
 const path=join(mkdtempSync(join(tmpdir(),'sv-florist-upgrade-')),'coordinator.sqlite');
 let store=new Store(path);
 const admin=store.login('admin.sol@demo.local',DEMO_PASSWORD).user;
 const sale=store.checkout(admin,input());
 // Reconstruct the old demo's catalog and schema on disk before reopening.
 store.db.exec('PRAGMA foreign_keys=OFF');
 store.db.prepare("UPDATE products SET id='sol-p1',sku='SV-001',name='Arroz extra 1 kg' WHERE id='sol-f1'").run();
 store.db.prepare("UPDATE sale_lines SET product_id='sol-p1',name='Arroz extra 1 kg' WHERE sale_id=?").run(sale.id);
 const event=JSON.parse(store.db.prepare('SELECT payload FROM outbox').get()!.payload as string);
 delete event.order;event.lines[0].productId='sol-p1';event.lines[0].name='Arroz extra 1 kg';
 const historicalPayload=JSON.stringify(event);
 store.db.prepare('UPDATE outbox SET payload=?').run(historicalPayload);
 store.db.prepare("DELETE FROM products WHERE id LIKE '%-f%'").run();
 store.db.prepare("UPDATE tenants SET name='Comercial El Sol' WHERE id='sol'").run();
 store.db.exec("DELETE FROM settings WHERE key='florist_catalog_v1';ALTER TABLE products DROP COLUMN active;ALTER TABLE sales DROP COLUMN order_json;");
 store.close();store=new Store(path);
 try {
  assert.equal(store.tenant('sol').name,'Florería El Sol');
  assert.equal(store.products('sol').length,12);
  assert.equal(store.products('sol')[0].stock,36);
  const archived=store.db.prepare("SELECT stock,active FROM products WHERE id='sol-p1'").get()!;
  assert.equal(archived.stock,35);assert.equal(archived.active,0);
  assert.equal(store.sale(sale.id).lines[0].name,'Arroz extra 1 kg');
  assert.equal(store.sale(sale.id).total,450);assert.equal(store.sale(sale.id).order,undefined);
  assert.equal(store.db.prepare('SELECT payload FROM outbox').get()!.payload,historicalPayload);
  fails(()=>store.checkout(admin,input('sol-p1')),403);
  store.close();store=new Store(path);
  assert.equal(store.products('sol').length,12);
 }finally{store.close();}
});
