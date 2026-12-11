export type DocumentKind='ticket'|'boleta'|'factura';
export type IdentityKind='none'|'dni'|'ruc'|'ce'|'passport';
export interface BillingInput {
 kind:DocumentKind; identifyBuyer:boolean; identityKind:IdentityKind;
 identityNumber:string; customerName:string; customerAddress:string; customerEmail:string;
}
export interface IssuerProfile {legalName:string;tradeName:string;ruc:string;address:string;email:string;phone:string}
export interface BillingRecord {
 input:BillingInput; issuer:IssuerProfile; number:string; status:'internal'|'draft';
 currency:'PEN'; paymentTerms:'cash'; taxStatus:'not_configured';
}
export const emptyBilling=():BillingInput=>({kind:'ticket',identifyBuyer:false,identityKind:'none',identityNumber:'',customerName:'',customerAddress:'',customerEmail:''});
export const emptyIssuer=():IssuerProfile=>({legalName:'',tradeName:'',ruc:'',address:'',email:'',phone:''});
export const documentName=(kind:DocumentKind)=>({ticket:'Ticket interno',boleta:'Boleta · borrador',factura:'Factura · borrador'})[kind];
function stringField(source:Record<string,unknown>,key:string,max:number){const value=source[key]??'';if(typeof value!=='string'||value.length>max||/[\x00-\x1f\x7f]/.test(value))throw Error(`Campo del comprobante inválido: ${key}.`);return value.trim();}
function object(value:unknown){if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Completa los datos del comprobante.');return value as Record<string,unknown>;}
function email(value:string){if(value&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw Error('Registra un correo válido para el comprobante.');}
export function parseBillingInput(value:unknown):BillingInput {
 if(value===undefined)return emptyBilling(); // Existing clients can keep sending internal tickets.
 const source=object(value);
 if(!['ticket','boleta','factura'].includes(source.kind as string)||typeof source.identifyBuyer!=='boolean'||!['none','dni','ruc','ce','passport'].includes(source.identityKind as string))throw Error('Tipo de comprobante o documento de identidad inválido.');
 const input:BillingInput={kind:source.kind as DocumentKind,identifyBuyer:source.identifyBuyer,identityKind:source.identityKind as IdentityKind,identityNumber:stringField(source,'identityNumber',15),customerName:stringField(source,'customerName',200),customerAddress:stringField(source,'customerAddress',250),customerEmail:stringField(source,'customerEmail',120)};
 email(input.customerEmail);
 const number=input.identityNumber;
 if(input.identityKind==='none'&&number)throw Error('Selecciona el tipo del documento de identidad.');
 if(input.identityKind==='dni'&&!/^\d{8}$/.test(number))throw Error('El DNI debe tener 8 dígitos.');
 if(input.identityKind==='ruc'&&!/^\d{11}$/.test(number))throw Error('El RUC debe tener 11 dígitos.');
 if(['ce','passport'].includes(input.identityKind)&&!/^[a-zA-Z0-9]{3,12}$/.test(number))throw Error('El documento debe tener entre 3 y 12 caracteres alfanuméricos.');
 return input;
}
export function parseIssuer(value:unknown):IssuerProfile {
 const source=object(value),issuer:IssuerProfile={legalName:stringField(source,'legalName',200),tradeName:stringField(source,'tradeName',100),ruc:stringField(source,'ruc',11),address:stringField(source,'address',250),email:stringField(source,'email',120),phone:stringField(source,'phone',25)};
 if(!issuer.legalName||!issuer.address||!/^\d{11}$/.test(issuer.ruc))throw Error('Completa la razón social, RUC de 11 dígitos y dirección del emisor.');
 email(issuer.email);if(issuer.phone&&!/^\+?[\d ()-]{6,25}$/.test(issuer.phone))throw Error('Teléfono del emisor inválido.');
 return issuer;
}
export function validateBilling(input:BillingInput,total:number,issuer:IssuerProfile|null) {
 if(input.kind==='factura'&&(input.identityKind!=='ruc'||!input.customerName||!input.customerAddress))throw Error('La factura requiere RUC, razón social y dirección del cliente.');
 if(input.kind==='boleta'&&(total>70000||input.identifyBuyer||input.identityKind!=='none')&&(!input.customerName||input.identityKind==='none'))throw Error('Esta boleta requiere nombre y documento del comprador (solicitud de identificación o importe mayor a S/ 700).');
 if(input.kind!=='ticket'){
  if(!issuer)throw Error('El administrador debe completar los Datos del emisor antes de preparar boletas o facturas.');
  parseIssuer(issuer);
 }
}
export function validateBillingRecord(record:BillingRecord,total:number){
 if(!record||!record.input)throw Error('Comprobante inválido.');
 const input=parseBillingInput(record.input);validateBilling(input,total,record.issuer);
 if(record.currency!=='PEN'||record.paymentTerms!=='cash'||record.taxStatus!=='not_configured'||record.status!==(input.kind==='ticket'?'internal':'draft')||typeof record.number!=='string'||!/^DEMO-[TBF]001-\d{8}$/.test(record.number)||record.number[5]!==({ticket:'T',boleta:'B',factura:'F'})[input.kind])throw Error('Estado o numeración de demostración inválidos.');
}
