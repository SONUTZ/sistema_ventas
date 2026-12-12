export type PaymentMethod='cash'|'transfer'|'yape'|'credit_card'|'debit_card';
export const paymentOptions:ReadonlyArray<{value:PaymentMethod;label:string}>=[
 {value:'cash',label:'Efectivo'},
 {value:'transfer',label:'Transferencia'},
 {value:'yape',label:'Yape'},
 {value:'credit_card',label:'Tarjeta de crédito'},
 {value:'debit_card',label:'Tarjeta de débito'},
];
export function paymentLabel(value:string){return paymentOptions.find(option=>option.value===value)?.label||'Medio no identificado';}
export function paymentNote(value:PaymentMethod){
 if(value==='yape')return 'Pago por Yape declarado. Verifica el abono en tu aplicación antes de confirmar el cobro.';
 if(value==='credit_card'||value==='debit_card')return `${paymentLabel(value)}: pago declarado. Verifica la aprobación en tu POS antes de confirmar el cobro.`;
 return 'Transferencia declarada por el cajero. Verifica el abono antes de confirmar el cobro.';
}
