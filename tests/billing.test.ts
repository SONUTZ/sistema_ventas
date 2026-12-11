import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store,DEMO_PASSWORD,AppError} from '../server/core.js';
import {Central} from '../server/central.js';
import {emptyOrder} from '../shared/florist.js';
import {emptyBilling,emptyIssuer,parseBillingInput,parseIssuer,validateBillingRecord} from '../shared/billing.js';
const issuer={...emptyIssuer(),legalName:'Emisor ficticio SAC',tradeName:'Florería de prueba',ruc:'20000000001',address:'Dirección ficticia 100'};
const invoice={...emptyBilling(),kind:'factura' as const,identifyBuyer:true,identityKind:'ruc' as const,identityNumber:'20000000002',customerName:'Cliente ficticio SAC',customerAddress:'Dirección ficticia 200',customerEmail:'cliente@example.invalid'};
const request=()=>({key:randomUUID(),registerId:'sol-1',payment:'cash' as const,received:10000,order:emptyOrder(),lines:[{productId:'sol-f1',quantity:1}]});
const fixture=()=>{const store=new Store(':memory:');return {store,admin:store.login('admin.sol@demo.local',DEMO_PASSWORD).user,cashier:store.login('caja1.sol@demo.local',DEMO_PASSWORD).user};};
const fails=(fn:()=>unknown,status=400)=>assert.throws(fn,(e:any)=>e instanceof AppError&&e.status===status);

test('Comprobantes: se validan estructura, longitudes, DNI, RUC y correo sin afirmar consulta oficial',()=>{
 assert.deepEqual(parseBillingInput(undefined),emptyBilling());
 for(const value of [null,[],{...invoice,identityNumber:'123'},{...invoice,identityKind:'dni',identityNumber:'1234567'},{...invoice,customerEmail:'correo-invalido'},{...invoice,customerName:'x'.repeat(201)},{...invoice,identifyBuyer:'true'}])assert.throws(()=>parseBillingInput(value));
 assert.throws(()=>parseIssuer(emptyIssuer()));assert.equal(parseIssuer(issuer).ruc,'20000000001');
});

test('Comprobantes: solo el administrador configura su emisor y el cajero usa esa configuración',()=>{
 const {store,admin,cashier}=fixture();try{
  fails(()=>store.saveIssuer(cashier,issuer),403);
  store.saveIssuer(admin,issuer);assert.deepEqual(store.issuer('sol'),issuer);assert.equal(store.issuer('norte'),null);
  const sale=store.checkout(cashier,{...request(),billing:invoice});assert.equal(sale.billing!.status,'draft');assert.equal(sale.billing!.number,'DEMO-F001-00000001');
 }finally{store.close();}
});

test('Comprobantes: factura sin emisor, RUC, razón social o dirección no registra venta',()=>{
 const {store,admin}=fixture();try{
  fails(()=>store.checkout(admin,{...request(),billing:invoice}));store.saveIssuer(admin,issuer);
  for(const billing of [{...invoice,identityKind:'dni',identityNumber:'12345678'},{...invoice,customerName:''},{...invoice,customerAddress:''}])fails(()=>store.checkout(admin,{...request(),billing:billing as any}));
  assert.equal(store.sales('sol').length,0);assert.equal(store.products('sol')[0].stock,36);assert.equal(store.outbox('sol').length,0);
 }finally{store.close();}
});

test('Comprobantes: boleta hasta S/ 700 y por encima usa el total del servidor',()=>{
 const {store,admin}=fixture();try{
  store.saveIssuer(admin,issuer);store.adjustStock(admin,'sol-f2',400,'Stock de prueba para límite de boleta');
  const base={...request(),received:100000,lines:[{productId:'sol-f2',quantity:140}],billing:{...emptyBilling(),kind:'boleta' as const}};
  const atLimit=store.checkout(admin,base);assert.equal(atLimit.total,70000);assert.equal(atLimit.billing!.input.identityKind,'none');
  fails(()=>store.checkout(admin,{...base,key:randomUUID(),lines:[{productId:'sol-f2',quantity:141}],total:100} as any));
  fails(()=>store.checkout(admin,{...request(),billing:{...base.billing,identifyBuyer:true}}));
  const identified=store.checkout(admin,{...base,key:randomUUID(),lines:[{productId:'sol-f2',quantity:141}],billing:{...base.billing,identityKind:'dni',identityNumber:'12345678',customerName:'Cliente ficticio'}});
  assert.equal(identified.total,70500);assert.equal(identified.billing!.number,'DEMO-B001-00000002');
 }finally{store.close();}
});

test('Comprobantes: datos congelados, reintentos y envío al central conservan el mismo documento',()=>{
 const {store,admin}=fixture(),central=new Central(':memory:',{sol:'key'});try{
  store.saveIssuer(admin,issuer);const body={...request(),billing:invoice},sale=store.checkout(admin,body);
  store.saveIssuer(admin,{...issuer,legalName:'Otro nombre ficticio'});
  assert.deepEqual(store.sale(sale.id).billing!.issuer,issuer);assert.equal(store.checkout(admin,body).id,sale.id);
  fails(()=>store.checkout(admin,{...body,billing:{...invoice,customerAddress:'Otra dirección'}}),409);
  const payload=JSON.parse(store.db.prepare('SELECT payload FROM outbox').get()!.payload as string);central.accept('sol',payload);
  assert.deepEqual(central.sales('sol')[0].billing,sale.billing);assert.equal(store.outbox('sol').length,1);
  assert.throws(()=>validateBillingRecord({...sale.billing!,status:'accepted'} as any,sale.total));
  assert.throws(()=>validateBillingRecord({...sale.billing!,number:'DEMO-B001-00000001'},sale.total));
 }finally{central.close();store.close();}
});

test('Comprobantes: fallos no consumen numeración y cambiar de tipo genera secuencias distintas',()=>{
 const {store,admin}=fixture();try{
  store.saveIssuer(admin,issuer);fails(()=>store.checkout(admin,{...request(),received:1,billing:invoice}));
  assert.equal(store.db.prepare('SELECT count(*) as n FROM document_sequences').get()!.n,0);
  assert.equal(store.checkout(admin,{...request(),billing:invoice}).billing!.number,'DEMO-F001-00000001');
  assert.equal(store.checkout(admin,{...request(),registerId:'sol-2',billing:invoice}).billing!.number,'DEMO-F001-00000002');
  assert.equal(store.checkout(admin,request()).billing!.number,'DEMO-T001-00000001');
 }finally{store.close();}
});

test('Comprobantes: actualización conserva ventas antiguas, eventos y claves de reintento',()=>{
 const path=join(mkdtempSync(join(tmpdir(),'sv-billing-upgrade-')),'coordinator.sqlite');let store=new Store(path);
 const admin=store.login('admin.sol@demo.local',DEMO_PASSWORD).user,body=request(),sale=store.checkout(admin,body);
 const payload=JSON.parse(store.db.prepare('SELECT payload FROM outbox').get()!.payload as string);delete payload.billing;
 const original=JSON.stringify(payload);store.db.prepare('UPDATE outbox SET payload=?').run(original);
 store.db.exec('ALTER TABLE sales DROP COLUMN billing_json;DROP TABLE document_sequences;');store.close();store=new Store(path);
 try{assert.equal(store.sale(sale.id).billing,undefined);assert.equal(store.checkout(admin,body).id,sale.id);assert.equal(store.db.prepare('SELECT payload FROM outbox').get()!.payload,original);assert.equal(store.sales('sol').length,1);assert.equal(store.products('sol')[0].stock,35);}finally{store.close();}
});
