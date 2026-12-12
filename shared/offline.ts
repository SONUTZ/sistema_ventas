import type {BillingInput} from './billing';
import type {FloristOrder} from './florist';
export interface DraftPayload {
 key:string;registerId:string;clientCreatedAt:string;
 lines:{productId:string;quantity:number;observedUnitPrice:number}[];
 order:FloristOrder;billing:BillingInput;
}
export interface PendingDraft {
 key:string;userId:string;tenantId:string;payload:DraftPayload;createdAt:string;
 status:'local'|'review'|'uploaded'|'pending'|'converted';error?:string;saleId?:string|null;
}
