import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const bundle=await build({entryPoints:['client/preview.ts'],bundle:true,platform:'browser',format:'esm',write:false,define:{'import.meta.env':'{"VITE_PUBLIC_PREVIEW":"true","BASE_URL":"/sistema_ventas/"}'}});
let instance=0;
async function preview(){return import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text+`\n// instance ${++instance}`).toString('base64'));}
const profiles=[
 ['proveedor@demo.local','provider',null],
 ['admin.sol@demo.local','admin',null],
 ['caja1.sol@demo.local','cashier','sol-1'],
 ['caja2.sol@demo.local','cashier','sol-2'],
];
test('each public profile opens its own role and register scope',async()=>{
 for(const [email,role,register] of profiles){
  const app=await preview();assert.equal(app.publicPreview,true);
  const result=await app.previewRequest('/login',{email});assert.equal(result.user.role,role);
  const snapshot=await app.previewRequest('/snapshot');assert.equal(snapshot.user.email,email);
  if(role==='provider'){assert.equal(snapshot.tenant,null);assert.deepEqual(snapshot.registers,[]);assert.deepEqual(snapshot.products,[]);}
  if(role==='admin'){assert.equal(snapshot.registers.length,2);assert.equal(snapshot.products.length,12);}
  if(role==='cashier'){assert.deepEqual(snapshot.registers.map(r=>r.id),[register]);assert.equal(snapshot.products.length,12);}
 }
});
test('Norte and unknown profiles stay unavailable in the public selector',async()=>{
 const app=await preview();
 for(const email of ['admin.norte@demo.local','caja1.norte@demo.local','caja2.norte@demo.local','unknown@example.invalid']){
  await assert.rejects(()=>app.previewRequest('/login',{email}),error=>error.status===400);
 }
 await assert.rejects(()=>app.previewRequest('/snapshot'),error=>error.status===401);
});
test('provider can inspect the fictitious business but cannot request another tenant',async()=>{
 const app=await preview();await app.previewRequest('/login',{email:'proveedor@demo.local'});
 const snapshot=await app.previewRequest('/snapshot?tenant=sol');assert.equal(snapshot.tenant.id,'sol');assert.equal(snapshot.products.length,12);
 await assert.rejects(()=>app.previewRequest('/snapshot?tenant=norte'),error=>error.status===403);
});
test('all public profiles reject writes and make no network requests',async()=>{
 const original=globalThis.fetch;let requests=0;globalThis.fetch=async()=>{requests++;throw Error('No network allowed');};
 try{
  for(const [email] of profiles){
   const app=await preview();await app.previewRequest('/login',{email});
   const before=await app.previewRequest('/snapshot');
   for(const path of ['/sales','/sales/void','/stock','/issuer','/tenant/status','/sync/connection','/sync/run','/offline-orders'])await assert.rejects(()=>app.previewRequest(path,{}));
   assert.deepEqual((await app.previewRequest('/snapshot')).sales,before.sales);
  }
  assert.equal(requests,0);
 }finally{globalThis.fetch=original;}
});
test('logout requires a new selection and a different profile can be opened',async()=>{
 const app=await preview();await app.previewRequest('/login',{email:'caja1.sol@demo.local'});
 await app.previewRequest('/logout',{});await assert.rejects(()=>app.previewRequest('/snapshot'),error=>error.status===401);
 await app.previewRequest('/login',{email:'caja2.sol@demo.local'});assert.equal((await app.previewRequest('/snapshot')).user.registerId,'sol-2');
});
test('changing returned demo data does not alter the session or inventory',async()=>{
 const app=await preview();const login=await app.previewRequest('/login',{email:'caja1.sol@demo.local'});login.user.role='provider';
 const first=await app.previewRequest('/snapshot');const stock=first.products[0].stock;first.products[0].stock=0;
 const second=await app.previewRequest('/snapshot');assert.equal(second.user.role,'cashier');assert.equal(second.products[0].stock,stock);
 assert.deepEqual(await app.previewRequest('/offline-orders'),{orders:[]});
});
