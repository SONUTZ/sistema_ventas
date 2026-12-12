import {defineConfig} from 'vite';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
function publicFiles(directory,prefix=''){
 return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?publicFiles(resolve(directory,entry.name),prefix+entry.name+'/'):[prefix+entry.name]);
}
export default defineConfig(({mode})=>({
 build:{outDir:'dist',emptyOutDir:true},
 server:{host:'127.0.0.1',port:8522,proxy:{'/api':{target:'http://127.0.0.1:8520'}}},
 plugins:mode==='public'?[]:[{name:'florist-offline-shell',generateBundle(options,bundle){
  const files=publicFiles(resolve('public'));
  const paths=['/','/index.html',...Object.keys(bundle).map(name=>'/'+name),...files.map(name=>'/'+name)];
  const version=createHash('sha256').update(JSON.stringify(Object.keys(bundle))).update(Buffer.concat(files.map(name=>readFileSync(resolve('public',name))))).digest('hex').slice(0,16);
  const source=readFileSync(resolve('pwa/sw-template.js'),'utf8').replace('__CACHE_NAME__',JSON.stringify('sv-shell-'+version)).replace('__PRECACHE__',JSON.stringify([...new Set(paths)]));
  this.emitFile({type:'asset',fileName:'sw.js',source});
 }}],
}));
