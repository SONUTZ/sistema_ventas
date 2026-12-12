import React from 'react';
import type {Sale} from '../shared/types';
import {documentName} from '../shared/billing';
import {paymentLabel} from '../shared/payments';
export function BillingDetails({sale}:{sale:Sale}){
 const doc=sale.billing;if(!doc)return null;
 const {input,issuer}=doc;
 return <div className="document-details">
  <div className={'document-status '+(doc.status==='draft'?'draft':'')}>{doc.status==='draft'?'BORRADOR · SIN VALIDEZ TRIBUTARIA':'TICKET INTERNO · NO TRIBUTARIO'}</div>
  <h4>{documentName(input.kind)}</h4><strong>{doc.number}</strong><small>Referencia de venta: {sale.number} · Moneda: PEN · Contado</small>
  <dl><dt>Emisor</dt><dd>{issuer.legalName||issuer.tradeName||'Negocio de demostración'}</dd>
   {issuer.tradeName&&issuer.legalName&&<><dt>Nombre comercial</dt><dd>{issuer.tradeName}</dd></>}
   {issuer.ruc&&<><dt>RUC del emisor</dt><dd>{issuer.ruc}</dd></>}
   {issuer.address&&<><dt>Dirección del emisor</dt><dd>{issuer.address}</dd></>}
   <dt>Cliente</dt><dd>{input.customerName||'Consumidor final sin identificar'}</dd>
   <dt>Medio de pago</dt><dd>{paymentLabel(sale.payment)}{sale.payment!=='cash'?' · declarado':''}</dd>
   {input.identityKind!=='none'&&<><dt>{({dni:'DNI',ruc:'RUC',ce:'Carné de extranjería',passport:'Pasaporte'} as const)[input.identityKind]}</dt><dd>{input.identityNumber}</dd></>}
   {input.customerAddress&&<><dt>Dirección del cliente</dt><dd>{input.customerAddress}</dd></>}
   {input.customerEmail&&<><dt>Correo registrado</dt><dd>{input.customerEmail}</dd></>}
  </dl>
  {doc.status==='draft'&&<p className="draft-disclaimer">Preparación de datos de {input.kind}. No se ha enviado a SUNAT ni existe CDR. Impuestos y afectación por producto pendientes de configuración. No acredita emisión electrónica ni crédito fiscal.</p>}
 </div>;
}
