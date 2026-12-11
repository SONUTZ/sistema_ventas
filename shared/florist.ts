export interface FloristOrder {
  fulfillment: 'counter' | 'pickup' | 'delivery';
  buyerName: string;
  buyerPhone: string;
  recipientName: string;
  recipientPhone: string;
  address: string;
  scheduledDate: string;
  scheduledTime: string;
  occasion: string;
  dedication: string;
}

export const emptyOrder = (): FloristOrder => ({
  fulfillment: 'counter', buyerName: '', buyerPhone: '', recipientName: '',
  recipientPhone: '', address: '', scheduledDate: '', scheduledTime: '',
  occasion: '', dedication: '',
});

// Used by the browser, coordinator and central. Historical sales may lack an order.
export function parseFloristOrder(value: unknown): FloristOrder {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Completa los datos del pedido de florería.');
  const source = value as Record<string, unknown>;
  const order = emptyOrder();
  if (!['counter', 'pickup', 'delivery'].includes(source.fulfillment as string))
    throw Error('Selecciona venta de mostrador, recojo o delivery.');
  order.fulfillment = source.fulfillment as FloristOrder['fulfillment'];
  const limits = {buyerName:100, buyerPhone:25, recipientName:100, recipientPhone:25,
    address:250, scheduledDate:10, scheduledTime:5, occasion:80, dedication:500} as const;
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const raw = source[key] ?? '';
    if (typeof raw !== 'string' || raw.length > limits[key] ||
        (key === 'dedication' ? /[\x00-\x08\x0b-\x1f\x7f]/ : /[\x00-\x1f\x7f]/).test(raw))
      throw Error(`Dato del pedido inválido: ${key}.`);
    order[key] = raw.trim();
  }
  for (const phone of [order.buyerPhone, order.recipientPhone]) {
    if (phone && (!/^\+?[0-9 ()-]+$/.test(phone) || phone.replace(/\D/g, '').length < 6 || phone.replace(/\D/g, '').length > 15))
      throw Error('Registra un teléfono válido, con 6 a 15 dígitos.');
  }
  if (order.fulfillment !== 'counter') {
    if (!order.buyerName || !order.buyerPhone)
      throw Error('Para programar el pedido, registra el comprador y su teléfono.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(order.scheduledDate) ||
        !Number.isFinite(Date.parse(order.scheduledDate + 'T12:00:00Z')) ||
        new Date(order.scheduledDate + 'T12:00:00Z').toISOString().slice(0,10) !== order.scheduledDate ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(order.scheduledTime))
      throw Error('Registra una fecha y hora válidas para el recojo o entrega (hora de Perú).');
  } else if (order.scheduledDate || order.scheduledTime) {
    throw Error('Selecciona recojo o delivery para programar una fecha.');
  }
  if (order.fulfillment === 'delivery' && (!order.recipientName || !order.recipientPhone || !order.address))
    throw Error('El delivery requiere destinatario, teléfono y dirección de entrega.');
  if (order.fulfillment !== 'delivery' && order.address)
    throw Error('La dirección de entrega corresponde únicamente al delivery.');
  return order;
}
