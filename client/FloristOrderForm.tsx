import React, {useState} from 'react';
import {Flower2, MapPin, Store, Truck} from 'lucide-react';
import {parseFloristOrder, type FloristOrder} from '../shared/florist';

export const fulfillmentLabel = (order: FloristOrder) =>
  ({counter:'Venta de mostrador', pickup:'Recojo programado', delivery:'Delivery'})[order.fulfillment];

export function orderDescription(order: FloristOrder) {
  return [fulfillmentLabel(order), order.scheduledDate &&
    `${order.scheduledDate.split('-').reverse().join('/')} · ${order.scheduledTime} (Perú)`].filter(Boolean).join(' · ');
}

export function FloristOrderForm({order, onChange, onSave}: {
  order: FloristOrder; onChange: (order: FloristOrder) => void; onSave: () => void;
}) {
  const [error, setError] = useState('');
  const update = (key: keyof FloristOrder, value: string) => onChange({...order, [key]:value});
  const mode = (fulfillment: FloristOrder['fulfillment']) => onChange({...order, fulfillment,
    address: fulfillment === 'delivery' ? order.address : '',
    scheduledDate: fulfillment === 'counter' ? '' : order.scheduledDate,
    scheduledTime: fulfillment === 'counter' ? '' : order.scheduledTime,
  });
  return <form onSubmit={e => {
    e.preventDefault();
    try { onChange(parseFloristOrder(order)); setError(''); onSave(); }
    catch (e) { setError((e as Error).message); }
  }} className="florist-order-form"><div className="modal-form-body">
    <div className="fulfillment-options" aria-label="Modalidad del pedido">
      {([['counter','Mostrador',Flower2],['pickup','Recojo',Store],['delivery','Delivery',Truck]] as const).map(([id,label,Icon]) =>
        <button key={id} type="button" aria-pressed={order.fulfillment===id}
          className={order.fulfillment===id?'selected':''} onClick={()=>mode(id)}><Icon size={19}/>{label}</button>)}
    </div>
    <p className="hint">{order.fulfillment==='counter' ? 'Entrega inmediata en tienda. Los datos personales son opcionales.' :
      'Registra los datos del contacto y la programación. Todos los horarios corresponden a Perú.'}</p>
    <div className="order-fields">
      <label className="field">Nombre del comprador{order.fulfillment!=='counter'?' *':''}
        <input maxLength={100} required={order.fulfillment!=='counter'} value={order.buyerName}
          onChange={e=>update('buyerName',e.target.value)} placeholder="Nombre y apellidos"/></label>
      <label className="field">Teléfono del comprador{order.fulfillment!=='counter'?' *':''}
        <input type="tel" maxLength={25} required={order.fulfillment!=='counter'} value={order.buyerPhone}
          onChange={e=>update('buyerPhone',e.target.value)} placeholder="Ej. +51 999 123 456"/></label>
      {order.fulfillment!=='counter' && <>
        <label className="field">Fecha de {order.fulfillment==='pickup'?'recojo':'entrega'} *
          <input type="date" required value={order.scheduledDate} onChange={e=>update('scheduledDate',e.target.value)}/></label>
        <label className="field">Hora · Perú *<input type="time" required value={order.scheduledTime}
          onChange={e=>update('scheduledTime',e.target.value)}/></label>
      </>}
      {order.fulfillment==='delivery' && <>
        <label className="field">Nombre de quien recibe *<input required maxLength={100} value={order.recipientName}
          onChange={e=>update('recipientName',e.target.value)}/></label>
        <label className="field">Teléfono de quien recibe *<input required type="tel" maxLength={25} value={order.recipientPhone}
          onChange={e=>update('recipientPhone',e.target.value)}/></label>
        <label className="field full"><span><MapPin size={14}/> Dirección y referencia *</span>
          <textarea required maxLength={250} rows={2} value={order.address}
            onChange={e=>update('address',e.target.value.replace(/\n/g,' '))} placeholder="Calle, número, distrito y referencia"/></label>
      </>}
      <label className="field full">Ocasión (opcional)<input list="floral-occasions" maxLength={80} value={order.occasion}
        onChange={e=>update('occasion',e.target.value)} placeholder="Cumpleaños, aniversario, agradecimiento…"/>
        <datalist id="floral-occasions">{['Cumpleaños','Aniversario','Agradecimiento','Condolencias','Celebración'].map(x=><option key={x} value={x}/>)}</datalist></label>
      <label className="field full">Dedicatoria (opcional)<textarea maxLength={500} rows={3} value={order.dedication}
        onChange={e=>update('dedication',e.target.value)} placeholder="Mensaje para acompañar las flores"/>
        <small>{order.dedication.length}/500 caracteres</small></label>
    </div>
    {error&&<p className="form-error" role="alert">{error}</p>}
    </div><div className="modal-actions"><button type="submit" className="btn primary">Guardar datos del pedido</button></div>
  </form>;
}
