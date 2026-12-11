from uuid import uuid4
from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand
from django.db import transaction
from ventas.models import Tenant, Register, User, Product
from ventas.services import setting, audit

CATALOG=[
 ('Rosa roja · tallo','Flores',450,36,'tallo','flower'),
 ('Rosa blanca · tallo','Flores',500,24,'tallo','flower'),
 ('Girasol · tallo','Flores',800,48,'tallo','sunflower'),
 ('Tulipán · tallo','Flores',1200,32,'tallo','flower'),
 ('Ramo de rosas clásico','Ramos',6500,15,'ramo','bouquet'),
 ('Ramo de girasoles','Ramos',5500,20,'ramo','sunflower'),
 ('Box de rosas premium','Arreglos',12000,10,'arreglo','gift'),
 ('Arreglo floral de mesa','Arreglos',9500,8,'arreglo','bouquet'),
 ('Orquídea en maceta','Plantas',8500,6,'maceta','plant'),
 ('Tarjeta de dedicatoria','Complementos',300,40,'unidad','card'),
 ('Globo de ocasión','Complementos',1500,4,'unidad','gift'),
 ('Box floral edición especial','Arreglos',15000,1,'arreglo','gift'),
]
class Command(BaseCommand):
    help='Crea únicamente una instalación vacía de demostración.'
    @transaction.atomic
    def handle(self,*args,**options):
        if Tenant.objects.exists():
            self.stdout.write('Se conservan los datos existentes.');return
        for pk,name in [('sol','Florería El Sol'),('norte','Florería del Norte')]:
            tenant=Tenant.objects.create(id=pk,name=name,category='Florería · demostración',status='active')
            for n in [1,2]: Register.objects.create(id=f'{pk}-{n}',tenant=tenant,name=f'Caja 0{n}')
            for n,(name,category,price,stock,unit,icon) in enumerate(CATALOG,1):
                Product.objects.create(id=f'{pk}-f{n}',tenant=tenant,sku=f'FL-{n:03d}',barcode=f'FLOR-{n:03d}',name=name,category=category,price=price,stock=stock+(8 if pk=='norte' and n!=12 else 0),unit=unit,icon=icon)
            for role,register,email,name in [('admin',None,f'admin.{pk}@demo.local','Administración '+tenant.name),('cashier',f'{pk}-1',f'caja1.{pk}@demo.local','Caja 01 '+tenant.name),('cashier',f'{pk}-2',f'caja2.{pk}@demo.local','Caja 02 '+tenant.name)]:
                User.objects.create(id=str(uuid4()),email=email,name=name,role=role,tenant=tenant,register_id=register,salt='',password_hash=make_password('DemoVentas!2026'))
        User.objects.create(id=str(uuid4()),email='proveedor@demo.local',name='Jorge · Proveedor',role='provider',salt='',password_hash=make_password('DemoVentas!2026'))
        setting('sync_enabled','true');setting('florist_catalog_v1','django');audit(None,'demo_initialized','Sistema','Dos florerías ficticias; dos cajas por negocio.')
        self.stdout.write('Catálogo y cuentas ficticias creados.')
