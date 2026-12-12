import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {IDBFactory} from 'fake-indexeddb';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const bundled=await build({entryPoints:['client/offline.ts'],bundle:true,format:'esm',platform:'browser',write:false,define:{'import.meta.env':'{"VITE_PUBLIC_PREVIEW":"false"}'}});
const code=bundled.outputFiles[0].text;
let moduleId=0;
async function fresh(reset=true){
 if(reset){globalThis.indexedDB=new IDBFactory();globalThis.window=Object.assign(new EventTarget(),{indexedDB:globalThis.indexedDB,isSecureContext:true});}
 return import('data:text/javascript;base64,'+Buffer.from(code+`\n// instance ${++moduleId}`).toString('base64'));
}
const user={id:'admin-a',tenantId:'sol',role:'admin',name:'Cuenta de prueba',email:'prueba@example.invalid'};
const other={...user,id:'admin-b',tenantId:'norte'};
const payload={key:'1234567890abcdef1234567890abcdef',registerId:'sol-1',clientCreatedAt:'2026-12-11T10:00:00Z',lines:[{productId:'sol-f1',quantity:1,observedUnitPrice:450}],order:{fulfillment:'counter',buyerName:'Cliente de prueba'},billing:{kind:'ticket'}};
const snapshot={user,tenant:{id:'sol'},tenants:[],registers:[],products:[{id:'sol-f1'}],sales:[{customer:'private-history'}],centralSales:[{customer:'private-central'}],audit:[{details:'private-audit'}],outbox:[{payload:'private-payload'}],sync:{enabled:true,pending:3,errors:1,synced:9}};

test('catalog cache excludes historical customer data and survives reload',async()=>{
 const first=await fresh();await first.cacheSnapshot(snapshot);
 const reloaded=await fresh(false),saved=await reloaded.cachedSnapshot();
 assert.deepEqual(saved.products,snapshot.products);
 assert.deepEqual(saved.sales,[]);assert.deepEqual(saved.centralSales,[]);assert.deepEqual(saved.audit,[]);assert.deepEqual(saved.outbox,[]);
});
test('cache expires and provider access clears the previous account cache',async()=>{
 const store=await fresh();await store.cacheSnapshot(snapshot);
 const original=Date.now;
 try{Date.now=()=>original()+5*3600000;assert.equal(await store.cachedSnapshot(),null);}finally{Date.now=original;}
 await store.cacheSnapshot({...snapshot,user:{...user,role:'provider',tenantId:null}});
 assert.equal(await store.cachedSnapshot(),null);
});
test('pending orders survive page reload and are scoped to their owner',async()=>{
 const store=await fresh();await store.saveLocalDraft(user,payload);
 const reload=await fresh(false);
 assert.equal((await reload.localDrafts(user)).length,1);
 assert.equal((await reload.localDrafts(other)).length,0);
 await assert.rejects(()=>reload.removeLocalDraft(other,payload.key));
});
test('network failure retains the order, acknowledgement removes it once',async()=>{
 const store=await fresh();await store.saveLocalDraft(user,payload);
 globalThis.fetch=async()=>{throw Error('Network down');};await store.syncLocalDrafts(user);
 assert.equal((await store.localDrafts(user)).length,1);
 let sent=0;
 globalThis.fetch=async(url,options)=>{sent++;assert.equal(url,'/api/offline-orders');assert.equal(JSON.parse(options.body).key,payload.key);return new Response(JSON.stringify({order:{key:payload.key,tenantId:'sol'}}),{status:200});};
 await store.syncLocalDrafts(user);await store.syncLocalDrafts(user);
 assert.equal(sent,1);assert.equal((await store.localDrafts(user)).length,0);
});
test('an invalid acknowledgement never discards a saved order',async()=>{
 const store=await fresh();await store.saveLocalDraft(user,payload);
 globalThis.fetch=async()=>new Response(JSON.stringify({order:{key:'wrong-key',tenantId:'sol'}}),{status:200});
 await store.syncLocalDrafts(user);assert.equal((await store.localDrafts(user)).length,1);
});
test('session failure retains orders; conflict is flagged for human review',async()=>{
 const store=await fresh();await store.saveLocalDraft(user,payload);
 globalThis.fetch=async()=>new Response(JSON.stringify({error:'Session expired'}),{status:401});await store.syncLocalDrafts(user);
 assert.equal((await store.localDrafts(user))[0].status,'local');
 globalThis.fetch=async()=>new Response(JSON.stringify({error:'Content conflict'}),{status:409});await store.syncLocalDrafts(user);
 assert.equal((await store.localDrafts(user))[0].status,'review');
});
test('unavailable storage reports failure instead of claiming a saved order',async()=>{
 const store=await fresh();delete window.indexedDB;
 await assert.rejects(()=>store.saveLocalDraft(user,payload));
});
test('generated service worker precaches the application and never intercepts the API',async()=>{
 const script=await readFile('dist/sw.js','utf8');const listeners={};let intercepted=false;
 const context={URL,Set,self:{location:{origin:'http://localhost:8520'},addEventListener:(name,callback)=>listeners[name]=callback}};
 vm.runInNewContext(script,context);
 listeners.fetch({request:{method:'GET',url:'http://localhost:8520/api/snapshot',mode:'cors'},respondWith:()=>{intercepted=true;}});
 assert.equal(intercepted,false);
 let cachedPaths=[];
 context.caches={open:async()=>({addAll:async paths=>{cachedPaths=paths;}})};
 let install;listeners.install({waitUntil:p=>{install=p;}});await install;
 assert.ok(cachedPaths.includes('/index.html'));assert.ok(cachedPaths.includes('/products/globo-ocasion.jpg'));
 assert.equal(cachedPaths.some(path=>path.startsWith('/api/')),false);
 context.fetch=async()=>{throw Error('Coordinator unavailable');};
 context.caches={open:async()=>({match:async path=>{assert.equal(path,'/index.html');return 'cached React shell';}})};
 let navigation;
 listeners.fetch({request:{method:'GET',url:'http://localhost:8520/',mode:'navigate'},respondWith:p=>{navigation=p;}});
 assert.equal(await navigation,'cached React shell');
});
