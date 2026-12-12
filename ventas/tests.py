import copy
import hashlib
import json
import sqlite3
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4
from django.core.management import call_command
from django.db import close_old_connections, connection
from django.test import Client, TestCase, TransactionTestCase, override_settings
from . import services as service
from .models import Tenant, User, Product, Sale, Operation, Outbox, Setting
from .validation import empty_order, empty_billing
from .sync import accept, synchronize, central_view
from .views import attempts

def body(product='sol-f1',quantity=1,register='sol-1'):
    return dict(key=str(uuid4()),registerId=register,lines=[dict(productId=product,quantity=quantity)],payment='cash',received=20000,order=empty_order(),billing=empty_billing())

class ApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_demo',verbosity=0)
    def setUp(self):
        attempts.clear()
        self.client=Client()
        result=self.client.post('/api/login',data=json.dumps(dict(email='admin.sol@demo.local',password='DemoVentas!2026')),content_type='application/json')
        self.assertEqual(result.status_code,200)
    def post(self,path,data,client=None):
        return (client or self.client).post('/api/'+path,data=json.dumps(data),content_type='application/json')
    def test_health_and_anonymous_session(self):
        self.assertEqual(Client().get('/api/snapshot').status_code,401)
        self.assertEqual(Client().get('/api/health').json()['backend'],'Django')
    def test_login_cookie_and_no_password_exposure(self):
        cookie=self.client.cookies['sv_session'];self.assertTrue(cookie['httponly']);self.assertEqual(cookie['samesite'],'Strict')
        data=self.client.get('/api/snapshot').json()
        self.assertEqual(len(data['products']),12)
        self.assertNotIn('password_hash',json.dumps(data));self.assertEqual(data['products'][0]['sku'],'FL-001')
    def test_isolation_and_cashier_register(self):
        self.assertEqual(self.client.get('/api/snapshot?tenant=norte').status_code,403)
        self.assertEqual(self.post('sales',body('norte-f1')).status_code,403)
        self.post('login',dict(email='caja1.sol@demo.local',password='DemoVentas!2026'))
        self.assertEqual(len(self.client.get('/api/snapshot').json()['registers']),1)
        self.assertEqual(self.post('sales',body(register='sol-2')).status_code,403)
        self.assertEqual(self.post('stock',dict(id='sol-f1',delta=1,reason='Ingreso de prueba')).status_code,403)
    def test_sale_authoritative_price_and_idempotency(self):
        request=body();request['lines'][0]['unitPrice']=1
        result=self.post('sales',request);self.assertEqual(result.status_code,200)
        sale=result.json()['sale'];self.assertEqual(sale['total'],450);self.assertEqual(sale['change'],19550)
        self.assertEqual(Product.objects.get(pk='sol-f1').stock,35)
        self.assertEqual(self.post('sales',request).json()['sale']['id'],sale['id'])
        self.assertEqual(Sale.objects.count(),1);self.assertEqual(Outbox.objects.count(),1)
        request['received']=25000;self.assertEqual(self.post('sales',request).status_code,409)

    def test_new_payment_methods_persist_without_change_and_replicate(self):
        db=sqlite3.connect(':memory:',isolation_level=None)
        db.executescript('CREATE TABLE receipts(tenant_id,entity_id,version,hash,received_at,PRIMARY KEY(tenant_id,entity_id,version));CREATE TABLE replica(tenant_id,entity_id,version,payload,PRIMARY KEY(tenant_id,entity_id));')
        try:
            for payment in ['yape','credit_card','debit_card']:
                with self.subTest(payment=payment):
                    request=body();request.update(payment=payment,received=0)
                    response=self.post('sales',request);self.assertEqual(response.status_code,200)
                    sale=response.json()['sale']
                    self.assertEqual(sale['payment'],payment);self.assertEqual(sale['received'],450);self.assertEqual(sale['change'],0)
                    self.assertEqual(Sale.objects.get(pk=sale['id']).payment,payment)
                    payload=json.loads(Outbox.objects.get(entity_id=sale['id']).payload)
                    self.assertTrue(accept('sol',payload,db)['accepted'])
                    replica=json.loads(db.execute('SELECT payload FROM replica WHERE entity_id=?',(sale['id'],)).fetchone()[0])
                    self.assertEqual(replica['payment'],payment)
            self.assertEqual(Product.objects.get(pk='sol-f1').stock,33)
        finally:db.close()

    def test_payment_retry_conflict_and_invalid_methods(self):
        request=body();request.update(payment='yape',received=0)
        sale=self.post('sales',request).json()['sale']
        self.assertEqual(self.post('sales',request).json()['sale']['id'],sale['id'])
        request['payment']='credit_card';self.assertEqual(self.post('sales',request).status_code,409)
        self.assertEqual(Sale.objects.count(),1)
        for invalid in ['unknown',None,{},[]]:
            request=body();request['payment']=invalid
            self.assertEqual(self.post('sales',request).status_code,400)

    def test_pending_order_can_be_reviewed_and_paid_by_debit_card(self):
        from .models import OfflineOrder
        draft=self.draft();self.post('offline-orders',draft)
        request=body();request.update(payment='debit_card',received=0,offlineOrderKey=draft['key'])
        response=self.post('sales',request);self.assertEqual(response.status_code,200)
        self.assertEqual(response.json()['sale']['payment'],'debit_card')
        self.assertEqual(OfflineOrder.objects.get().status,'converted')
    def test_atomic_rollback_insufficient_cash(self):
        request=body();request['received']=1
        self.assertEqual(self.post('sales',request).status_code,400)
        self.assertEqual(Product.objects.get(pk='sol-f1').stock,36)
        self.assertEqual(Sale.objects.count(),0);self.assertEqual(Operation.objects.count(),0)
    def test_invalid_shapes_quantities_and_json(self):
        for lines in [[],[None],[dict(productId='sol-f1',quantity=True)],[dict(productId='sol-f1',quantity=.5)],[dict(productId='sol-f1',quantity=-1)]]:
            request=body();request['lines']=lines;self.assertEqual(self.post('sales',request).status_code,400)
        self.assertEqual(self.client.post('/api/sales',data='{',content_type='application/json').status_code,400)
        self.assertEqual(Sale.objects.count(),0)
    def test_duplicate_lines_rejected(self):
        request=body();request['lines']*=2
        self.assertEqual(self.post('sales',request).status_code,400)
    def test_delivery_validation_and_evidence(self):
        request=body();request['order']['fulfillment']='delivery'
        self.assertEqual(self.post('sales',request).status_code,400)
        request['order'].update(buyerName='Cliente ficticio',buyerPhone='999111222',recipientName='Persona ficticia',recipientPhone='999222333',address='Dirección ficticia 123',scheduledDate='2026-12-20',scheduledTime='15:30',dedication='Primera línea\nSegunda línea')
        result=self.post('sales',request);self.assertEqual(result.status_code,200)
        self.assertEqual(result.json()['sale']['order'],request['order'])
        self.assertEqual(json.loads(Outbox.objects.get().payload)['order'],request['order'])
    def test_calendar_and_optional_contact_validation(self):
        request=body();request['order'].update(fulfillment='pickup',buyerName='Prueba',buyerPhone='999111222',scheduledDate='2026-02-30',scheduledTime='10:00')
        self.assertEqual(self.post('sales',request).status_code,400)
        request=body();request['order']['buyerPhone']='abc';self.assertEqual(self.post('sales',request).status_code,400)
    def test_billing_and_issuer_snapshot(self):
        issuer=dict(legalName='Emisor ficticio',tradeName='',ruc='20000000001',address='Dirección de prueba 100',email='',phone='')
        self.assertEqual(self.post('issuer',issuer).status_code,200)
        request=body();request['billing'].update(kind='factura',identifyBuyer=True,identityKind='ruc',identityNumber='20000000002',customerName='Cliente ficticio',customerAddress='Dirección ficticia 200')
        sale=self.post('sales',request).json()['sale'];self.assertEqual(sale['billing']['status'],'draft')
        issuer['legalName']='Otro nombre';self.post('issuer',issuer)
        self.assertEqual(json.loads(Sale.objects.get().billing_json)['issuer']['legalName'],'Emisor ficticio')
    def test_boleta_threshold_and_missing_issuer(self):
        request=body('sol-f12');request['billing']['kind']='boleta'
        self.assertEqual(self.post('sales',request).status_code,400)
        request=body('sol-f7',6);request['received']=80000;request['billing']['kind']='boleta'
        self.assertEqual(self.post('sales',request).status_code,400)
    def test_document_sequences_shared_between_registers(self):
        first=self.post('sales',body()).json()['sale']['billing']['number']
        second=self.post('sales',body(register='sol-2')).json()['sale']['billing']['number']
        self.assertEqual([first,second],['DEMO-T001-00000001','DEMO-T001-00000002'])
    def test_void_is_once_and_preserves_history(self):
        sale=self.post('sales',body()).json()['sale']
        for _ in range(2): self.assertEqual(self.post('sales/void',dict(id=sale['id'],reason='Cancelación de prueba')).status_code,200)
        self.assertEqual(Product.objects.get(pk='sol-f1').stock,36)
        self.assertEqual(Sale.objects.get().version,2);self.assertEqual(Outbox.objects.count(),2)
    def test_stock_adjustment_cannot_go_negative(self):
        self.assertEqual(self.post('stock',dict(id='sol-f1',delta=-37,reason='Merma de prueba')).status_code,409)
        self.assertEqual(self.post('stock',dict(id='sol-f1',delta=3,reason='Ingreso de prueba')).status_code,200)
        self.assertEqual(Product.objects.get(pk='sol-f1').stock,39)
    def test_pause_and_logout(self):
        Tenant.objects.filter(pk='sol').update(status='paused')
        self.assertEqual(self.client.get('/api/snapshot').status_code,403)
        self.assertEqual(self.post('logout',{}).status_code,200)
    def test_origin_json_and_rate_limit(self):
        self.assertEqual(self.client.post('/api/sales',data=json.dumps(body()),content_type='application/json',HTTP_ORIGIN='https://otro.invalid').status_code,403)
        self.assertEqual(self.client.post('/api/sales',data='{}',content_type='text/plain').status_code,415)
        anonymous=Client()
        for _ in range(15): self.post('login',dict(email='x@demo.local',password='no'),anonymous)
        self.assertEqual(self.post('login',dict(email='x@demo.local',password='no'),anonymous).status_code,429)
    def test_provider_scope_and_mutation_permissions(self):
        self.post('login',dict(email='proveedor@demo.local',password='DemoVentas!2026'))
        self.assertEqual(len(self.client.get('/api/snapshot').json()['tenants']),2)
        self.assertEqual(self.post('sales',body()).status_code,403)
        self.assertEqual(self.post('tenant/status',dict(id='sol',status='paused')).status_code,200)
    def test_legacy_password_upgrades_after_login(self):
        user=User.objects.get(email='admin.sol@demo.local');user.salt='legacy-salt'
        user.password_hash=hashlib.scrypt(b'DemoVentas!2026',salt=user.salt.encode(),n=16384,r=8,p=1,dklen=64,maxmem=64*1024*1024).hex();user.save()
        self.assertEqual(self.post('login',dict(email=user.email,password='DemoVentas!2026')).status_code,200)
        user.refresh_from_db();self.assertEqual(user.salt,'');self.assertTrue(user.password_hash.startswith('pbkdf2_sha256$'))
    def test_central_dedup_and_newer_version(self):
        sale=self.post('sales',body()).json()['sale'];payload=json.loads(Outbox.objects.get().payload)
        db=sqlite3.connect(':memory:',isolation_level=None)
        db.executescript('CREATE TABLE receipts(tenant_id,entity_id,version,hash,received_at,PRIMARY KEY(tenant_id,entity_id,version));CREATE TABLE replica(tenant_id,entity_id,version,payload,PRIMARY KEY(tenant_id,entity_id));')
        try:
            self.assertFalse(accept('sol',payload,db)['duplicate']);self.assertTrue(accept('sol',payload,db)['duplicate'])
            new=copy.deepcopy(payload);new['version']=2;new['status']='voided';accept('sol',new,db);accept('sol',payload,db)
            self.assertEqual(db.execute('SELECT version FROM replica').fetchone()[0],2)
            changed=copy.deepcopy(payload);changed['received']+=1
            with self.assertRaises(service.AppError): accept('sol',changed,db)
        finally: db.close()
    def test_outbox_cut_failure_and_recovery(self):
        self.post('sales',body());service.setting('sync_enabled','false')
        self.assertTrue(synchronize()['paused']);service.setting('sync_enabled','true')
        with patch('ventas.sync.call',side_effect=OSError('Central no disponible')): synchronize()
        self.assertEqual(Outbox.objects.get().status,'error')
        with patch('ventas.sync.call',return_value={'accepted':True}): self.assertEqual(synchronize()['sent'],1)
        self.assertEqual(Outbox.objects.get().status,'synced');self.assertEqual(Outbox.objects.get().attempts,2)
    def test_central_rejects_unsigned_request(self):
        from django.test import RequestFactory
        with patch('ventas.sync.keys',return_value={'sol':'test-key'}):
            response=central_view(RequestFactory().post('/events',data='{}',content_type='application/json'))
        self.assertEqual(response.status_code,401)
    def test_frontend_and_photos(self):
        response=self.client.get('/');self.assertEqual(response.status_code,200)
        self.assertEqual(self.client.get('/products/box-rosas-premium.jpg').get('Content-Type'),'image/jpeg')
        self.assertNotEqual(self.client.get('/../requirements.txt').status_code,200)

    def draft(self):
        return dict(key=str(uuid4()),registerId='sol-1',clientCreatedAt=service.now(),lines=[dict(productId='sol-f1',quantity=2,observedUnitPrice=450)],order=empty_order(),billing=empty_billing())
    def test_pending_order_does_not_sell_or_reserve_stock(self):
        from .models import OfflineOrder
        payload=self.draft()
        response=self.post('offline-orders',payload)
        self.assertEqual(response.status_code,200);self.assertEqual(response.json()['order']['status'],'pending')
        self.assertEqual(Product.objects.get(pk='sol-f1').stock,36)
        self.assertEqual(Sale.objects.count(),0);self.assertEqual(Outbox.objects.count(),0)
        self.assertEqual(self.post('offline-orders',payload).status_code,200)
        self.assertEqual(OfflineOrder.objects.count(),1)
        payload['lines'][0]['quantity']=3
        self.assertEqual(self.post('offline-orders',payload).status_code,409)
    def test_pending_order_prices_and_stock_rechecked_on_conversion(self):
        from .models import OfflineOrder
        draft=self.draft();self.post('offline-orders',draft)
        Product.objects.filter(pk='sol-f1').update(price=700,stock=1)
        checkout=body(quantity=2);checkout['offlineOrderKey']=draft['key']
        self.assertEqual(self.post('sales',checkout).status_code,409)
        self.assertEqual(OfflineOrder.objects.get().status,'pending')
        Product.objects.filter(pk='sol-f1').update(stock=5)
        response=self.post('sales',checkout);self.assertEqual(response.status_code,200)
        self.assertEqual(response.json()['sale']['total'],1400)
        self.assertEqual(OfflineOrder.objects.get().status,'converted')
        self.assertEqual(self.post('sales',checkout).json()['sale']['id'],response.json()['sale']['id'])
        checkout['key']=str(uuid4());self.assertEqual(self.post('sales',checkout).status_code,409)
        self.assertEqual(Sale.objects.count(),1)
    def test_pending_order_scope_and_invalid_data(self):
        draft=self.draft();draft['lines'][0]['productId']='norte-f1'
        self.assertEqual(self.post('offline-orders',draft).status_code,403)
        draft=self.draft();draft['clientCreatedAt']='fecha';self.assertEqual(self.post('offline-orders',draft).status_code,400)
        draft=self.draft();draft['lines'][0]['quantity']=True;self.assertEqual(self.post('offline-orders',draft).status_code,400)
        draft=self.draft();self.post('offline-orders',draft)
        self.post('login',dict(email='admin.norte@demo.local',password='DemoVentas!2026'))
        self.assertEqual(self.client.get('/api/offline-orders').json()['orders'],[])
        foreign=body('norte-f1',register='norte-1');foreign['offlineOrderKey']=draft['key']
        self.assertEqual(self.post('sales',foreign).status_code,404)
    def test_cashier_can_only_convert_own_pending_orders(self):
        draft=self.draft();self.post('offline-orders',draft)
        self.post('login',dict(email='caja1.sol@demo.local',password='DemoVentas!2026'))
        self.assertEqual(self.client.get('/api/offline-orders').json()['orders'],[])
        sale=body();sale['offlineOrderKey']=draft['key']
        self.assertEqual(self.post('sales',sale).status_code,403)
    def test_service_worker_and_manifest_are_served(self):
        self.assertEqual(self.client.get('/sw.js').status_code,200)
        self.assertEqual(self.client.get('/sw.js')['Service-Worker-Allowed'],'/')
        self.assertEqual(self.client.get('/manifest.webmanifest')['Content-Type'],'application/manifest+json')

class ConcurrentSaleTests(TransactionTestCase):
    def test_two_registers_last_unit(self):
        call_command('seed_demo',verbosity=0)
        def sell(register):
            close_old_connections()
            try:
                user=User.objects.get(email=f'caja{register}.sol@demo.local')
                try: service.checkout(user,body('sol-f12',register=f'sol-{register}'));return 200
                except service.AppError as error: return error.status
            finally: close_old_connections()
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(sell,[1,2]))
        self.assertEqual(sorted(results),[200,409])
        self.assertEqual(Product.objects.get(pk='sol-f12').stock,0);self.assertEqual(Sale.objects.count(),1)

class ImportTests(TransactionTestCase):
    def test_import_preserves_sale_stock_and_can_only_run_once(self):
        from .management.commands.import_legacy import MODELS
        from .models import SaleLine, DocumentSequence
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);legacy=root/'coordinator.sqlite'
            db=sqlite3.connect(legacy)
            for model in MODELS:
                fields=[field for field in model._meta.concrete_fields if not field.auto_created]
                # Legacy composite-key tables had no generated id column.
                columns=','.join('"'+field.column+'" '+('INTEGER' if field.get_internal_type() in ['IntegerField','PositiveIntegerField','BigIntegerField','AutoField'] else 'TEXT') for field in fields)
                db.execute('CREATE TABLE "'+model._meta.db_table+'" ('+columns+')')
            db.execute("INSERT INTO tenants VALUES('sol','Florería de prueba','Florería','active')")
            db.execute("INSERT INTO registers VALUES('sol-1','sol','Caja 01',1)")
            # Build inserts using column names rather than model field declaration order.
            db.execute("INSERT INTO users(id,email,name,role,tenant_id,register_id,salt,password_hash) VALUES('u1','prueba@demo.local','Prueba','admin','sol',NULL,'salt','hash')")
            db.execute("INSERT INTO products(id,tenant_id,sku,barcode,name,category,price,stock,low_stock,unit,icon,active) VALUES('sol-f1','sol','FL-001','FLOR-001','Rosa','Flores',450,35,5,'tallo','flower',1)")
            order=service.dumps(empty_order());billing=service.dumps({'historical':'preserved'})
            db.execute('INSERT INTO sales(id,tenant_id,register_id,operator_id,number,created_at,payment,status,total,received,change,version,note,order_json,billing_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',('sale-legacy-123456','sol','sol-1','u1','01-000001',service.now(),'cash','completed',450,500,50,1,None,order,billing))
            db.execute("INSERT INTO sale_lines(sale_id,product_id,name,quantity,unit_price,line_total) VALUES('sale-legacy-123456','sol-f1','Rosa',1,450,450)")
            db.execute("INSERT INTO document_sequences(tenant_id,kind,sequence) VALUES('sol','ticket',1)")
            db.commit();db.close();original_hash=hashlib.sha256(legacy.read_bytes()).hexdigest()
            with override_settings(DATA_DIR=root):
                call_command('import_legacy',source=legacy,verbosity=0)
                self.assertEqual(Product.objects.get().stock,35)
                self.assertEqual(Sale.objects.get().billing_json,billing)
                self.assertEqual(SaleLine.objects.count(),1);self.assertEqual(DocumentSequence.objects.get().sequence,1)
                call_command('import_legacy',source=legacy,verbosity=0)
                self.assertEqual(Sale.objects.count(),1)
            self.assertEqual(original_hash,hashlib.sha256(legacy.read_bytes()).hexdigest())
            self.assertEqual(len(list((root/'backups').glob('*.sqlite'))),1)
