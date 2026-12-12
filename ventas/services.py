import hashlib
import hmac
import json
import re
import secrets
import time
from uuid import uuid4
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.db.models import F
from django.utils import timezone
from .models import Tenant, Register, User, Session, Product, Sale, SaleLine, Operation, DocumentSequence, StockMove, Outbox, Audit, Setting
from .validation import AppError, require, integer, parse_order, parse_billing, empty_billing, parse_issuer, validate_billing
from .payments import PAYMENT_METHODS

def now(): return timezone.now().isoformat(timespec='milliseconds').replace('+00:00','Z')
def dumps(value): return json.dumps(value,ensure_ascii=False,separators=(',',':'))
def setting(key, value=None):
    if value is not None:
        Setting.objects.update_or_create(key=key,defaults={'value':value})
    result=Setting.objects.filter(key=key).first()
    return result.value if result else None
def audit(tenant,action,actor,details): Audit.objects.create(tenant_id=tenant,action=action,actor=actor,details=details,created_at=now())
def issuer(tenant):
    value=setting('issuer_'+tenant)
    return json.loads(value) if value else None
def principal(user): return dict(id=user.id,name=user.name,email=user.email,role=user.role,tenantId=user.tenant_id,registerId=user.register_id)
def get_tenant(pk):
    value=Tenant.objects.filter(pk=pk).first()
    require(value is not None,'Negocio no encontrado.',404)
    return value
def active(user):
    require(not user.tenant_id or get_tenant(user.tenant_id).status=='active','Este negocio está pausado por el proveedor.',403)
def scope(user,requested=None):
    if user.role=='provider':
        if requested: get_tenant(requested)
        return requested or None
    require(not requested or requested==user.tenant_id,'No tienes acceso a ese negocio.',403)
    return user.tenant_id
def authenticate(token):
    value=Session.objects.select_related('user').filter(hash=hashlib.sha256(token.encode()).hexdigest(),expires__gt=int(time.time()*1000)).first()
    require(value is not None,'Inicia sesión para continuar.',401)
    active(value.user)
    return value.user
def login(email,password):
    require(isinstance(email,str) and isinstance(password,str) and len(email)<=120 and len(password)<=200,'Credenciales inválidas.')
    user=User.objects.filter(email=email.strip().lower()).first()
    valid=False
    if user and user.salt:
        candidate=hashlib.scrypt(password.encode(),salt=user.salt.encode(),n=16384,r=8,p=1,dklen=64,maxmem=64*1024*1024).hex()
        valid=hmac.compare_digest(candidate,user.password_hash)
    else:
        valid=check_password(password,user.password_hash if user else make_password('invalid-demo-password'))
    require(user is not None and valid,'Correo o contraseña incorrectos.',401)
    active(user)
    with transaction.atomic():
        if user.salt:
            user.password_hash=make_password(password);user.salt='';user.save(update_fields=['salt','password_hash'])
        token=secrets.token_hex(32)
        Session.objects.create(hash=hashlib.sha256(token.encode()).hexdigest(),user=user,expires=int(time.time()*1000)+12*3600000)
        audit(user.tenant_id,'login',user.name,'Inicio de sesión en Django.')
    return token,user
def logout(token): Session.objects.filter(hash=hashlib.sha256(token.encode()).hexdigest()).delete()
def admin(user): require(user.role=='admin' and user.tenant_id,'Solo el administrador del negocio puede realizar esta acción.',403)
def save_issuer(user,value):
    admin(user);value=parse_issuer(value)
    with transaction.atomic():
        setting('issuer_'+user.tenant_id,dumps(value));audit(user.tenant_id,'issuer_updated',user.name,'Datos del emisor actualizados para futuros documentos de prueba.')
    return value
def sale_dto(sale):
    result=dict(id=sale.id,tenantId=sale.tenant_id,registerId=sale.register_id,operatorId=sale.operator_id,operatorName=sale.operator.name,number=sale.number,createdAt=sale.created_at,payment=sale.payment,status=sale.status,total=sale.total,received=sale.received,change=sale.change,version=sale.version,note=sale.note)
    for field,key in [('order_json','order'),('billing_json','billing')]:
        if getattr(sale,field): result[key]=json.loads(getattr(sale,field))
    result['lines']=[dict(productId=l.product_id,quantity=l.quantity,name=l.name,unitPrice=l.unit_price,lineTotal=l.line_total) for l in sale.lines.order_by('id')]
    result['syncStatus']=Outbox.objects.filter(entity_id=sale.id,version=sale.version).values_list('status',flat=True).first() or 'pending'
    return result
def enqueue(sale):
    payload=sale_dto(sale);payload.pop('syncStatus',None)
    Outbox.objects.create(tenant_id=sale.tenant_id,entity_id=sale.id,version=sale.version,payload=dumps(payload),created_at=now())
def get_sale(pk,tenant):
    value=Sale.objects.select_related('operator').filter(pk=pk,tenant_id=tenant).first()
    require(value is not None,'Venta no encontrada.',404)
    return value
def check_register(user,pk):
    require(isinstance(pk,str) and len(pk)<=80,'Caja inválida.')
    value=Register.objects.filter(pk=pk,tenant_id=user.tenant_id).first()
    require(value is not None and (user.role!='cashier' or user.register_id==pk),'Caja no autorizada.',403)
    return value
@transaction.atomic
def checkout(user,data):
    require(user.role!='provider' and user.tenant_id,'Usa una cuenta del negocio para vender.',403);active(user)
    require(isinstance(data,dict),'Venta inválida.')
    key=data.get('key');require(isinstance(key,str) and re.fullmatch(r'[-a-zA-Z0-9]{16,80}',key),'Identificador de operación inválido.')
    register=check_register(user,data.get('registerId'))
    lines=data.get('lines');require(isinstance(lines,list) and 1<=len(lines)<=100,'Agrega entre 1 y 100 productos.')
    require(all(isinstance(l,dict) and isinstance(l.get('productId'),str) and integer(l.get('quantity'),1,9999) for l in lines),'Producto o cantidad inválidos.')
    require(isinstance(data.get('payment'),str) and data['payment'] in PAYMENT_METHODS,'Medio de pago inválido.')
    require(integer(data.get('received'),0,100000000),'Monto recibido inválido.')
    order=parse_order(data.get('order'));billing=parse_billing(data['billing']) if 'billing' in data else empty_billing()
    # Keep the exact legacy JSON field order and representation for retries imported from Node.
    normalized={}
    if 'billing' in data: normalized['billing']=billing
    if 'offlineOrderKey' in data: normalized['offlineOrderKey']=data['offlineOrderKey']
    normalized.update(order=order,registerId=register.id,payment=data['payment'],received=data['received'],lines=sorted(lines,key=lambda line:line['productId']))
    digest=hashlib.sha256(dumps(normalized).encode()).hexdigest()
    repeated=Operation.objects.filter(tenant_id=user.tenant_id,key=key).first()
    if repeated:
        require(repeated.request_hash==digest,'La clave de operación ya se usó con otra venta.',409)
        return sale_dto(get_sale(repeated.sale_id,user.tenant_id))
    draft=None
    if 'offlineOrderKey' in data:
        from .offline_orders import checkout_draft
        draft=checkout_draft(user,data['offlineOrderKey'])
        require(draft.register_id==register.id,'Revisa el pedido en su caja original.')
    seen=set();prepared=[];total=0
    for line in normalized['lines']:
        require(line['productId'] not in seen,'Producto repetido.');seen.add(line['productId'])
        product=Product.objects.filter(pk=line['productId'],tenant_id=user.tenant_id,active=1).first()
        require(product is not None,'Producto no autorizado para tu negocio.',403)
        require(product.stock>=line['quantity'],f'Stock insuficiente de {product.name}. Disponible: {product.stock}.',409)
        prepared.append((product,line['quantity']));total+=product.price*line['quantity']
    require(total<=100000000,'El total supera el límite de demostración.')
    require(data['payment']!='cash' or data['received']>=total,'El monto recibido es menor al total.')
    profile=issuer(user.tenant_id);validate_billing(billing,total,profile)
    sequence,_=DocumentSequence.objects.get_or_create(tenant_id=user.tenant_id,kind=billing['kind'])
    sequence.sequence+=1;require(sequence.sequence<=99999999,'Numeración interna agotada.',409);sequence.save()
    record=dict(input=billing,issuer=profile or dict(legalName='',tradeName=get_tenant(user.tenant_id).name,ruc='',address='',email='',phone=''),number=f"DEMO-{dict(ticket='T',boleta='B',factura='F')[billing['kind']]}001-{sequence.sequence:08d}",status='internal' if billing['kind']=='ticket' else 'draft',currency='PEN',paymentTerms='cash',taxStatus='not_configured')
    register.sequence+=1;register.save(update_fields=['sequence'])
    received=total if data['payment']!='cash' else data['received']
    number=re.sub(r'\D','',register.name).zfill(2)+f'-{register.sequence:06d}'
    sale=Sale.objects.create(id=str(uuid4()),tenant_id=user.tenant_id,register=register,operator=user,number=number,created_at=now(),payment=data['payment'],status='completed',total=total,received=received,change=received-total,order_json=dumps(order),billing_json=dumps(record))
    for product,quantity in prepared:
        changed=Product.objects.filter(pk=product.id,tenant_id=user.tenant_id,stock__gte=quantity).update(stock=F('stock')-quantity)
        require(changed==1,'El stock cambió en otra caja. Revisa la venta.',409)
        SaleLine.objects.create(sale=sale,product=product,name=product.name,quantity=quantity,unit_price=product.price,line_total=product.price*quantity)
        StockMove.objects.create(id=str(uuid4()),tenant_id=user.tenant_id,product_id=product.id,delta=-quantity,reason='sale',actor=user.name,created_at=now(),sale_id=sale.id)
    Operation.objects.create(tenant_id=user.tenant_id,key=key,request_hash=digest,sale=sale)
    if draft:
        draft.status='converted';draft.sale=sale;draft.save(update_fields=['status','sale'])
    audit(user.tenant_id,'sale_completed',user.name,f'Venta {number} por {total} céntimos.');enqueue(sale)
    return sale_dto(sale)
@transaction.atomic
def void_sale(user,pk,reason):
    admin(user);require(isinstance(pk,str) and len(pk)<=80,'Venta inválida.')
    require(isinstance(reason,str) and 5<=len(reason.strip())<=500,'Registra un motivo de 5 a 500 caracteres.')
    sale=get_sale(pk,user.tenant_id)
    if sale.status=='voided': return sale_dto(sale)
    for line in sale.lines.all():
        Product.objects.filter(pk=line.product_id,tenant_id=user.tenant_id).update(stock=F('stock')+line.quantity)
        StockMove.objects.create(id=str(uuid4()),tenant_id=user.tenant_id,product_id=line.product_id,delta=line.quantity,reason='void',actor=user.name,created_at=now(),sale_id=sale.id)
    sale.status='voided';sale.version+=1;sale.note=reason.strip();sale.save()
    audit(user.tenant_id,'sale_voided',user.name,f'Venta {sale.number}: {reason.strip()}');enqueue(sale)
    return sale_dto(sale)
@transaction.atomic
def adjust_stock(user,pk,delta,reason):
    admin(user)
    require(isinstance(pk,str) and len(pk)<=80 and integer(delta,-99999,99999) and delta!=0 and isinstance(reason,str) and 5<=len(reason.strip())<=500,'Registra cantidad entera y motivo de 5 a 500 caracteres.')
    product=Product.objects.filter(pk=pk,tenant_id=user.tenant_id).first();require(product is not None,'Producto no encontrado.',404)
    require(product.stock+delta>=0,'El ajuste produciría stock negativo.',409)
    Product.objects.filter(pk=pk).update(stock=F('stock')+delta)
    StockMove.objects.create(id=str(uuid4()),tenant_id=user.tenant_id,product_id=pk,delta=delta,reason=reason.strip(),actor=user.name,created_at=now())
    audit(user.tenant_id,'stock_adjusted',user.name,f'{product.name}: {delta:+}. {reason.strip()}')
@transaction.atomic
def toggle_tenant(user,pk,status):
    require(user.role=='provider','Acción exclusiva del proveedor.',403)
    require(isinstance(pk,str) and len(pk)<=80 and status in ['active','paused'],'Estado inválido.')
    tenant=get_tenant(pk);tenant.status=status;tenant.save(update_fields=['status']);audit(pk,'tenant_status',user.name,status)
def sync_summary(tenant=None):
    rows=Outbox.objects.all()
    if tenant: rows=rows.filter(tenant_id=tenant)
    return dict(enabled=setting('sync_enabled')!='false',pending=rows.exclude(status='synced').count(),errors=rows.filter(status='error').count(),synced=rows.filter(status='synced').count(),lastSync=setting('last_sync'),lastError=setting('last_error'),centralReachable=None if setting('central_reachable') is None else setting('central_reachable')=='true')
def snapshot(user,requested=None):
    from .sync import central_sales
    tenant=scope(user,requested);sales=Sale.objects.select_related('operator').order_by('-created_at')
    if tenant: sales=sales.filter(tenant_id=tenant)
    products=Product.objects.filter(tenant_id=tenant,active=1)
    registers=Register.objects.filter(tenant_id=tenant)
    if user.role=='cashier': registers=registers.filter(pk=user.register_id)
    audits=Audit.objects.order_by('-id');events=Outbox.objects.order_by('-id')
    if tenant: audits=audits.filter(tenant_id=tenant);events=events.filter(tenant_id=tenant)
    return dict(user=principal(user),issuer=issuer(tenant) if tenant else None,tenants=list((Tenant.objects.all() if user.role=='provider' else Tenant.objects.filter(pk=user.tenant_id)).values('id','name','category','status')),tenant=dict(id=tenant,name=get_tenant(tenant).name,category=get_tenant(tenant).category,status=get_tenant(tenant).status) if tenant else None,registers=[dict(id=r.id,tenantId=r.tenant_id,name=r.name) for r in registers],products=[dict(id=p.id,tenantId=p.tenant_id,sku=p.sku,barcode=p.barcode,name=p.name,category=p.category,price=p.price,stock=p.stock,lowStock=p.low_stock,unit=p.unit,icon=p.icon) for p in sorted(products,key=lambda p:int(p.sku.split('-')[-1]))],sales=[sale_dto(s) for s in sales[:500]],sync=sync_summary(tenant),centralSales=central_sales(tenant),audit=[dict(id=a.id,tenantId=a.tenant_id,action=a.action,actor=a.actor,details=a.details,createdAt=a.created_at) for a in audits[:150]],outbox=[dict(id=o.id,tenantId=o.tenant_id,entityId=o.entity_id,version=o.version,status=o.status,attempts=o.attempts,error=o.error,createdAt=o.created_at) for o in events[:500]])
