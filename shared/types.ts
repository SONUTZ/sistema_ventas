import type {PaymentMethod} from './payments.js';
import type {BillingInput,BillingRecord,IssuerProfile} from './billing.js';
import type {FloristOrder} from './florist.js';
export type Role='provider'|'admin'|'cashier';
export interface Principal{id:string;name:string;email:string;role:Role;tenantId:string|null}
export interface Product{id:string;sku:string;barcode:string;name:string;category:string;price:number;stock:number;lowStock:number;unit:string;icon:string;tenantId:string}
export interface Line{productId:string;quantity:number;name:string;unitPrice:number;lineTotal:number}
export interface Sale{id:string;tenantId:string;registerId:string;operatorId:string;operatorName:string;number:string;createdAt:string;payment:PaymentMethod;status:'completed'|'voided';total:number;received:number;change:number;lines:Line[];version:number;syncStatus?:string;note?:string;order?:FloristOrder;billing?:BillingRecord}
export interface SaleInput{offlineOrderKey?:string;key:string;registerId:string;lines:{productId:string;quantity:number}[];payment:PaymentMethod;received:number;order:FloristOrder;billing?:BillingInput}
export interface Tenant{id:string;name:string;category:string;status:string}
export interface Register{id:string;tenantId:string;name:string}
export interface SyncSummary{enabled:boolean;pending:number;errors:number;synced:number;lastSync:string|null;lastError:string|null;centralReachable:boolean|null}
export interface Snapshot{issuer?:IssuerProfile|null;user:Principal;tenants:Tenant[];tenant:Tenant|null;registers:Register[];products:Product[];sales:Sale[];sync:SyncSummary;centralSales:Sale[];audit:{id:number;action:string;actor:string;createdAt:string;tenantId:string|null;details:string}[];outbox:{id:number;tenantId:string;entityId:string;version:number;status:string;attempts:number;error:string|null;createdAt:string}[]}
