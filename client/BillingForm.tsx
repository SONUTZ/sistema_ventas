import React,{useState} from 'react';
import {ReceiptText,FileText,Building2,Info} from 'lucide-react';
import {parseBillingInput,parseIssuer,validateBilling,emptyIssuer,type BillingInput,type DocumentKind,type IssuerProfile} from '../shared/billing';

export function BillingForm({input,onChange,total,issuer,buyerName,onSave,onConfigure}:{input:BillingInput;onChange:(input:BillingInput)=>void;total:number;issuer:IssuerProfile|null;buyerName:string;onSave:()=>void;onConfigure?:()=>void}){
 const [error,setError]=useState('');
 const update=(key:keyof BillingInput,value:string|boolean)=>onChange({...input,[key]:value});
 const identify=input.kind==='factura'||input.kind==='boleta'&&(input.identifyBuyer||total>70000||input.identityKind!=='none');
 const select=(kind:DocumentKind)=>{setError('');onChange({...input,kind,identifyBuyer:kind==='factura'||kind==='boleta'&&input.identifyBuyer,identityKind:kind==='factura'?'ruc':kind==='ticket'?'none':input.identityKind,identityNumber:kind==='ticket'||kind==='factura'&&input.identityKind!=='ruc'?'':input.identityNumber});};
 return <form className="billing-form" onSubmit={e=>{e.preventDefault();setError('');try{const parsed=parseBillingInput(input);validateBilling(parsed,total,issuer);onChange(parsed);onSave();}catch(e){setError((e as Error).message);}}}><div className="modal-form-body">
  <div className="fulfillment-options">{([['ticket','Ticket',ReceiptText],['boleta','Boleta',FileText],['factura','Factura',Building2]] as const).map(([kind,label,Icon])=><button type="button" key={kind} aria-pressed={input.kind===kind} className={input.kind===kind?'selected':''} onClick={()=>select(kind)}><Icon size={17}/>{label}</button>)}</div>
  <div className="billing-note"><Info size={17}/><p>{input.kind==='ticket'?'Ticket interno de la venta. No sustituye un comprobante tributario.':'Se preparará un borrador sin validez tributaria. La emisión electrónica requiere la integración con SUNAT/PSE y la configuración de impuestos.'}</p></div>
  {input.kind==='boleta'&&<label className="checkbox billing-identify"><input type="checkbox" checked={identify} disabled={total>70000} onChange={e=>onChange({...input,identifyBuyer:e.target.checked,identityKind:e.target.checked?'dni':'none',identityNumber:''})}/>Identificar al comprador{total>70000?' · obligatorio por importe mayor a S/ 700':''}</label>}
  {input.kind!=='ticket'&&!issuer&&<div className="banner warning"><div><strong>Faltan los datos del emisor.</strong><p>El administrador debe registrar RUC, razón social y dirección de la florería.</p>{onConfigure&&<button type="button" className="text-btn" onClick={onConfigure}>Configurar emisor</button>}</div></div>}
  {buyerName&&<button type="button" className="text-btn" onClick={()=>update('customerName',buyerName)}>Usar nombre del comprador del pedido</button>}
  <div className="order-fields">
   {(identify||input.kind==='ticket')&&<>
    <label className="field">Tipo de documento{identify?' *':' (opcional)'}<select value={input.identityKind} disabled={input.kind==='factura'} onChange={e=>onChange({...input,identityKind:e.target.value as BillingInput['identityKind'],identityNumber:''})}>
     {!identify&&<option value="none">Sin documento</option>}{identify&&input.identityKind==='none'&&<option value="none">Seleccionar documento</option>}<option value="dni">DNI</option><option value="ruc">RUC</option><option value="ce">Carné de extranjería</option><option value="passport">Pasaporte</option></select></label>
    <label className="field">Número de documento{identify?' *':''}<input disabled={input.identityKind==='none'} required={identify} inputMode={['dni','ruc'].includes(input.identityKind)?'numeric':'text'} maxLength={input.identityKind==='dni'?8:input.identityKind==='ruc'?11:12} value={input.identityNumber} onChange={e=>update('identityNumber',e.target.value)} autoComplete="off"/></label>
   </>}
   <label className="field full">{input.kind==='factura'?'Razón social del cliente *':identify?'Nombres y apellidos / razón social *':'Nombre del cliente (opcional)'}<input required={identify} maxLength={200} value={input.customerName} onChange={e=>update('customerName',e.target.value)}/></label>
   <label className="field full">Dirección del cliente{input.kind==='factura'?' *':' (opcional)'}<input required={input.kind==='factura'} maxLength={250} value={input.customerAddress} onChange={e=>update('customerAddress',e.target.value)}/></label>
   <label className="field full">Correo para el comprobante (opcional)<input type="email" maxLength={120} value={input.customerEmail} onChange={e=>update('customerEmail',e.target.value)}/><small>Se guarda como contacto. Esta fase no envía correos.</small></label>
  </div>
  <p className="hint">Moneda: soles · Condición: contado. El documento identifica a quien compra; el destinatario de las flores se registra en el pedido. DNI/RUC se comprueban por formato; no se consulta su existencia ni estado.</p>
  {error&&<p className="form-error" role="alert">{error}</p>}
  </div><div className="modal-actions"><button type="submit" className="btn primary">Guardar datos del comprobante</button></div>
 </form>;
}

export function IssuerSettings({issuer,editable,act}:{issuer:IssuerProfile|null;editable:boolean;act:(path:string,body:unknown,message:string)=>Promise<unknown>}){
 const [draft,setDraft]=useState<IssuerProfile>(issuer||emptyIssuer()),[busy,setBusy]=useState(false),[error,setError]=useState('');
 return <section className="panel issuer-panel"><div className="panel-title"><div><h2>Datos del negocio emisor</h2><p>Se conservará una copia de estos datos en cada nuevo documento.</p></div><Building2 size={25}/></div>
  <form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{const profile=parseIssuer(draft);await act('/issuer',profile,'Datos del emisor guardados para futuros documentos.');setDraft(profile);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><div className="modal-form-body">
   <fieldset disabled={!editable||busy}><div className="order-fields">{([['legalName','Razón social / nombres del titular',200,true],['tradeName','Nombre comercial',100,false],['ruc','RUC del emisor',11,true],['address','Dirección del establecimiento / domicilio fiscal',250,true],['email','Correo del negocio',120,false],['phone','Teléfono del negocio',25,false]] as const).map(([key,label,max,required])=><label key={key} className={'field '+(key==='address'?'full':'')}>{label}{required?' *':''}<input type={key==='email'?'email':key==='phone'?'tel':'text'} inputMode={key==='ruc'?'numeric':undefined} required={required} maxLength={max} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>)}</div></fieldset>
   <p className="hint">Estos datos se usan para documentos de prueba. No ingreses clave SOL ni certificados. El RUC se valida por longitud y dígitos; no se verifica ante SUNAT. Los documentos anteriores conservan el emisor que tenían al registrarse.</p>
   <div className="billing-note"><Info size={18}/><p>Boletas y facturas permanecerán como borradores. Aún no se generan XML firmados, CDR ni correlativos fiscales, y no se ha configurado la afectación tributaria de los productos.</p></div>
   {error&&<p className="form-error" role="alert">{error}</p>}
   </div><div className="modal-actions"><button className="btn primary" disabled={!editable||busy}>{busy?'Guardando…':'Guardar datos del emisor'}</button></div>
  </form>
 </section>;
}
