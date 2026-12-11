import {defineConfig} from 'vite';
export default defineConfig({build:{outDir:'dist',emptyOutDir:true},server:{host:'127.0.0.1',port:8522,proxy:{'/api':{target:'http://127.0.0.1:8520',changeOrigin:true}}}});
