import hashlib
import json
import re
from datetime import datetime
from django.db import transaction
from .models import OfflineOrder, Product
from .services import active, check_register, now, audit
from .validation import require, integer, parse_order, parse_billing

def serialize(draft):
    return dict(key=draft.key,userId=draft.user_id,tenantId=draft.tenant_id,payload=draft.payload,createdAt=draft.created_at,status=draft.status,saleId=draft.sale_id)

def allowed(user):
    require(user.tenant_id and user.role in ['admin','cashier'],'Usa una cuenta del negocio para preparar pedidos.',403)
    active(user)

def list_orders(user):
    allowed(user)
    rows=OfflineOrder.objects.filter(tenant_id=user.tenant_id)
    if user.role=='cashier': rows=rows.filter(user_id=user.id,register_id=user.register_id)
    return [serialize(row) for row in rows.order_by('-created_at')[:500]]

@transaction.atomic
def receive_order(user,data):
    allowed(user)
    key=data.get('key')
    require(isinstance(key,str) and re.fullmatch(r'[-a-zA-Z0-9]{16,80}',key),'Identificador de pedido inválido.')
    register=check_register(user,data.get('registerId'))
    created=data.get('clientCreatedAt')
    require(isinstance(created,str) and len(created)<=40,'Fecha local inválida.')
    try: require(datetime.fromisoformat(created.replace('Z','+00:00')).tzinfo is not None,'La fecha debe incluir zona horaria.')
    except ValueError: require(False,'Fecha local inválida.')
    source=data.get('lines')
    require(isinstance(source,list) and 1<=len(source)<=100,'Agrega entre 1 y 100 productos.')
    lines=[];seen=set()
    for line in source:
        require(isinstance(line,dict) and isinstance(line.get('productId'),str) and integer(line.get('quantity'),1,9999) and integer(line.get('observedUnitPrice'),1,100000000),'Detalle de pedido inválido.')
        pk=line['productId'];require(pk not in seen,'Producto repetido.');seen.add(pk)
        require(Product.objects.filter(pk=pk,tenant_id=user.tenant_id).exists(),'Producto no autorizado para tu negocio.',403)
        lines.append(dict(productId=pk,quantity=line['quantity'],observedUnitPrice=line['observedUnitPrice']))
    payload=dict(key=key,registerId=register.id,clientCreatedAt=created,lines=sorted(lines,key=lambda l:l['productId']),order=parse_order(data.get('order')),billing=parse_billing(data.get('billing')))
    digest=hashlib.sha256(json.dumps(payload,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
    previous=OfflineOrder.objects.filter(pk=key).first()
    if previous:
        require(previous.tenant_id==user.tenant_id and previous.user_id==user.id,'La clave ya está en uso por otra operación.',409)
        require(previous.payload_hash==digest,'Este pedido ya fue recibido con contenido diferente.',409)
        return serialize(previous)
    draft=OfflineOrder.objects.create(key=key,tenant_id=user.tenant_id,user=user,register=register,payload=payload,payload_hash=digest,created_at=now())
    audit(user.tenant_id,'offline_order_received',user.name,f'Pedido {key[:12]} recibido sin cobro ni reserva de stock.')
    return serialize(draft)

def checkout_draft(user,key):
    require(isinstance(key,str) and re.fullmatch(r'[-a-zA-Z0-9]{16,80}',key),'Pedido pendiente inválido.')
    draft=OfflineOrder.objects.filter(pk=key,tenant_id=user.tenant_id).first()
    require(draft is not None,'Pedido pendiente no encontrado.',404)
    require(user.role=='admin' or draft.user_id==user.id and draft.register_id==user.register_id,'Pedido no autorizado.',403)
    require(draft.status=='pending','Este pedido ya se convirtió en venta.',409)
    return draft
