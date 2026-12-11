import hashlib
import sqlite3
from pathlib import Path
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from ventas.models import Tenant, Register, User, Session, Product, Sale, SaleLine, Operation, StockMove, Outbox, Audit, Setting, DocumentSequence
from ventas.services import setting, dumps, now

MODELS=[Tenant,Register,User,Session,Product,Sale,SaleLine,Operation,StockMove,Outbox,Audit,Setting,DocumentSequence]
class Command(BaseCommand):
    help='Importa una copia coherente de la base anterior; nunca escribe en coordinator.sqlite.'
    def add_arguments(self,parser): parser.add_argument('--source',type=Path,default=settings.DATA_DIR/'coordinator.sqlite')
    def handle(self,*args,**options):
        if setting('legacy_import_v1'):
            self.stdout.write('La importación ya está registrada; no se repite.');return
        source=options['source'].resolve()
        if not source.is_file(): self.stdout.write('No hay base anterior; usa seed_demo.');return
        if Tenant.objects.exists(): raise CommandError('La base Django ya tiene datos: no se mezclan dos carteras.')
        require_tables={m._meta.db_table for m in MODELS}
        snapshot=sqlite3.connect(':memory:')
        original=sqlite3.connect(source.as_uri()+'?mode=ro',uri=True,timeout=20)
        try: original.backup(snapshot)
        finally: original.close()
        try:
            tables={row[0] for row in snapshot.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if not require_tables.issubset(tables): raise CommandError('La base anterior no tiene el esquema completo de florería/comprobantes; no se importa parcialmente.')
            snapshot.row_factory=sqlite3.Row
            stamp=now().replace(':','').replace('.','')
            backups=settings.DATA_DIR/'backups';backups.mkdir(exist_ok=True)
            backup_path=backups/f'coordinator_antes_django_{stamp}.sqlite'
            backup=sqlite3.connect(backup_path)
            try: snapshot.backup(backup)
            finally: backup.close()
            counts={}
            with transaction.atomic():
                for model in MODELS:
                    rows=snapshot.execute('SELECT * FROM "'+model._meta.db_table+'"').fetchall()
                    entries=[]
                    for row in rows:
                        entry={field.attname:row[field.column] for field in model._meta.concrete_fields if field.column in row.keys()}
                        entries.append(model(**entry))
                    model.objects.bulk_create(entries,batch_size=200)
                    count=model.objects.count()
                    if count!=len(rows): raise CommandError('No coincide el conteo de '+model._meta.db_table)
                    counts[model._meta.db_table]=count
                # Confirm immutable sale content and exact stock, not only row counts.
                for row in snapshot.execute('SELECT id,stock FROM products'):
                    if Product.objects.get(pk=row['id']).stock!=row['stock']: raise CommandError('Stock diferente tras importar.')
                for row in snapshot.execute('SELECT id,total,order_json,billing_json FROM sales'):
                    sale=Sale.objects.get(pk=row['id'])
                    if (sale.total,sale.order_json,sale.billing_json)!=(row['total'],row['order_json'],row['billing_json']): raise CommandError('Venta alterada tras importar.')
                setting('legacy_import_v1',dumps({'source':str(source),'backup':str(backup_path),'sha256':hashlib.sha256(backup_path.read_bytes()).hexdigest(),'counts':counts,'importedAt':now()}))
            self.stdout.write(dumps({'imported':counts,'backup':str(backup_path),'original_modified':False}))
        finally: snapshot.close()
