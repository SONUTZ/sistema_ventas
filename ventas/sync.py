import hashlib
import hmac
import json
import logging
import secrets
import sqlite3
import threading
import time
from urllib.request import Request, urlopen
from django.conf import settings
from django.db import close_old_connections
from django.http import JsonResponse
from .models import Outbox, Tenant
from .services import dumps, now, setting
from .validation import AppError, require, integer, parse_order, parse_billing, validate_billing

lock=threading.Lock()
def keys():
    path=settings.DATA_DIR/'sync-keys.json'
    if not path.exists():
        try:
            with path.open('x',encoding='utf8') as file: json.dump({t.id:secrets.token_hex(32) for t in Tenant.objects.all()},file)
        except FileExistsError: pass
    return json.loads(path.read_text(encoding='utf8'))
def signature(secret,tenant,timestamp,body): return hmac.new(secret.encode(),(tenant+'\n'+timestamp+'\n'+body).encode(),hashlib.sha256).hexdigest()
def call(tenant,path,body=None):
    timestamp=str(int(time.time()*1000));text=body or ''
    request=Request(settings.CENTRAL_URL+path,data=body.encode() if body else None,headers={'Content-Type':'application/json','X-Tenant':tenant,'X-Timestamp':timestamp,'X-Signature':signature(keys()[tenant],tenant,timestamp,text)})
    with urlopen(request,timeout=2) as response: return json.load(response)
def synchronize(tenant=None):
    if setting('sync_enabled')=='false': return {'paused':True}
    if not lock.acquire(blocking=False): return {'busy':True}
    try:
        rows=Outbox.objects.exclude(status='synced').order_by('id')
        if tenant: rows=rows.filter(tenant_id=tenant)
        sent=0
        for row in rows[:100]:
            try:
                ack=call(row.tenant_id,'/events',row.payload)
                require(ack.get('accepted') is True,'El central no confirmó la operación.',502)
                row.status='synced';row.error=None;row.attempts+=1;row.save(update_fields=['status','error','attempts'])
                setting('last_sync',now());setting('last_error','');setting('central_reachable','true');sent+=1
            except Exception as error:
                row.status='error';row.error=str(error)[:300];row.attempts+=1;row.save(update_fields=['status','error','attempts'])
                setting('last_error',row.error);setting('central_reachable','false');break
        if not rows.exists():
            try:
                with urlopen(settings.CENTRAL_URL+'/health',timeout=2) as response: setting('central_reachable',str(response.status==200).lower())
            except Exception: setting('central_reachable','false')
        return {'sent':sent}
    finally: lock.release()
def central_sales(tenant):
    # Snapshot reads the persisted cache; network calls run only in the worker/manual sync.
    result=[]
    for pk in ([tenant] if tenant else Tenant.objects.values_list('id',flat=True)):
        result.extend(json.loads(setting('central_cache_'+pk) or '[]'))
    return result
def refresh_cache():
    if setting('sync_enabled')=='false': return
    for tenant in Tenant.objects.values_list('id',flat=True):
        try: setting('central_cache_'+tenant,dumps(call(tenant,'/sales')['sales']))
        except Exception: pass
def worker(stop):
    while not stop.is_set():
        close_old_connections()
        try: synchronize();refresh_cache()
        except Exception: logging.exception('Error en trabajador de sincronización')
        finally: close_old_connections()
        stop.wait(5)
def open_central():
    path=settings.DATA_DIR/'central.sqlite'
    db=sqlite3.connect(path,timeout=20,isolation_level=None)
    db.execute('PRAGMA journal_mode=WAL')
    db.executescript('CREATE TABLE IF NOT EXISTS receipts(tenant_id TEXT NOT NULL,entity_id TEXT NOT NULL,version INTEGER NOT NULL,hash TEXT NOT NULL,received_at TEXT NOT NULL,PRIMARY KEY(tenant_id,entity_id,version));CREATE TABLE IF NOT EXISTS replica(tenant_id TEXT NOT NULL,entity_id TEXT NOT NULL,version INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(tenant_id,entity_id));')
    return db
def accept(tenant,payload,db):
    require(isinstance(payload,dict) and payload.get('tenantId')==tenant and isinstance(payload.get('id'),str) and integer(payload.get('version'),1,2147483647) and payload.get('status') in ['completed','voided'] and integer(payload.get('total'),0,100000000),'Evento inválido.')
    if 'order' in payload: parse_order(payload['order'])
    if 'billing' in payload:
        record=payload['billing'];require(isinstance(record,dict),'Comprobante inválido.')
        billing=parse_billing(record.get('input'));validate_billing(billing,payload['total'],record.get('issuer'))
        import re
        require(record.get('currency')=='PEN' and record.get('paymentTerms')=='cash' and record.get('taxStatus')=='not_configured' and record.get('status')==('internal' if billing['kind']=='ticket' else 'draft') and re.fullmatch(r'DEMO-'+dict(ticket='T',boleta='B',factura='F')[billing['kind']]+r'001-[0-9]{8}',record.get('number','')),'Comprobante inválido.')
    lines=payload.get('lines');require(isinstance(lines,list) and 1<=len(lines)<=100,'Detalle inválido.')
    seen=set();total=0
    for line in lines:
        require(isinstance(line,dict) and isinstance(line.get('productId'),str) and line['productId'].startswith(tenant+'-') and line['productId'] not in seen and integer(line.get('quantity'),1,9999) and integer(line.get('unitPrice'),1,100000000) and line.get('lineTotal')==line['quantity']*line['unitPrice'],'Detalle inválido.')
        seen.add(line['productId']);total+=line['lineTotal']
    require(total==payload['total'],'Total distinto del detalle.')
    text=dumps(payload);digest=hashlib.sha256(text.encode()).hexdigest()
    db.execute('BEGIN IMMEDIATE')
    try:
        previous=db.execute('SELECT hash FROM receipts WHERE tenant_id=? AND entity_id=? AND version=?',(tenant,payload['id'],payload['version'])).fetchone()
        if previous:
            require(previous[0]==digest,'Mismo evento con contenido diferente.',409)
            db.execute('COMMIT');return {'accepted':True,'duplicate':True}
        db.execute('INSERT INTO receipts VALUES(?,?,?,?,?)',(tenant,payload['id'],payload['version'],digest,now()))
        db.execute('INSERT INTO replica VALUES(?,?,?,?) ON CONFLICT(tenant_id,entity_id) DO UPDATE SET version=excluded.version,payload=excluded.payload WHERE excluded.version>replica.version',(tenant,payload['id'],payload['version'],text))
        db.execute('COMMIT');return {'accepted':True,'duplicate':False}
    except Exception: db.execute('ROLLBACK');raise
def central_view(request):
    try:
        if request.path=='/health' and request.method=='GET': return JsonResponse({'ok':True,'mode':'django-central-local-demo'})
        require(len(request.body)<=1024*1024,'Solicitud demasiado grande.',413)
        tenant=request.headers.get('X-Tenant','');timestamp=request.headers.get('X-Timestamp','');signed=request.headers.get('X-Signature','');secret=keys().get(tenant)
        require(secret and timestamp.isdigit() and len(timestamp)==13 and abs(int(time.time()*1000)-int(timestamp))<300000,'Firma no válida.',401)
        require(hmac.compare_digest(signature(secret,tenant,timestamp,request.body.decode()),signed),'Firma no válida.',401)
        db=open_central()
        try:
            if request.method=='POST' and request.path=='/events': return JsonResponse(accept(tenant,json.loads(request.body),db))
            if request.method=='GET' and request.path=='/sales': return JsonResponse({'sales':[json.loads(row[0]) for row in db.execute('SELECT payload FROM replica WHERE tenant_id=? ORDER BY rowid DESC LIMIT 1000',(tenant,))]})
            raise AppError(404,'Ruta no encontrada.')
        finally: db.close()
    except AppError as error: return JsonResponse({'error':str(error)},status=error.status)
    except (ValueError,UnicodeDecodeError): return JsonResponse({'error':'Evento inválido.'},status=400)
    except Exception:
        logging.exception('Error en central de demostración')
        return JsonResponse({'error':'No se pudo procesar el evento.'},status=500)
def central_wsgi(environ,start_response):
    from django.core.handlers.wsgi import WSGIRequest
    close_old_connections()
    try:
        response=central_view(WSGIRequest(environ))
        start_response(str(response.status_code)+' '+response.reason_phrase,list(response.items()))
        return [response.content]
    finally: close_old_connections()
