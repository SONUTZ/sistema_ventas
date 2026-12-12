import {publicPreview,previewRequest} from './preview';
export async function request<T=any>(path:string,body?:unknown):Promise<T>{
 if(publicPreview)return previewRequest<T>(path,body);
 let response:Response;
 try {response=await fetch('/api'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000)});}
 catch {throw Error('El coordinador no responde. Puedes guardar un pedido pendiente en este equipo; el cobro necesita conexión.');}
 let data:any;
 try{data=await response.json();}catch{throw Object.assign(Error('Respuesta inesperada del coordinador.'),{status:response.status});}
 if(!response.ok)throw Object.assign(Error(data.error||'No se pudo completar la solicitud.'),{status:response.status});
 return data as T;
}
