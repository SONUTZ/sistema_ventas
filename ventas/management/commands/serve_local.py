import os
import threading
from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import connections
from backend.wsgi import application
from ventas.sync import central_wsgi, keys, open_central, worker

class Command(BaseCommand):
    help='Arranca React + Django y el central independiente de demostración usando Waitress.'
    def add_arguments(self,parser):
        parser.add_argument('--lan',action='store_true')
        parser.add_argument('--port',type=int,default=int(os.environ.get('SV_PORT','8520')))
        parser.add_argument('--central-port',type=int,default=int(os.environ.get('SV_CENTRAL_PORT','8521')))
    def handle(self,*args,**options):
        from waitress import create_server
        if not (settings.BASE_DIR/'dist/index.html').is_file(): raise CommandError('Ejecuta npm run build antes de iniciar.')
        call_command('migrate',interactive=False,verbosity=0)
        call_command('import_legacy');call_command('seed_demo')
        keys();open_central().close()
        # Remote central deployments run separately; default starts a separate local listener.
        settings.CENTRAL_URL=os.environ.get('SV_CENTRAL_URL',f"http://127.0.0.1:{options['central_port']}")
        host='0.0.0.0' if options['lan'] else '127.0.0.1'
        if options['lan'] and 'DJANGO_ALLOWED_HOSTS' not in os.environ:
            raise CommandError('Define DJANGO_ALLOWED_HOSTS con la IP del coordinador para usar --lan.')
        central=None
        try:
            if not os.environ.get('SV_CENTRAL_URL'):
                central=create_server(central_wsgi,host='127.0.0.1',port=options['central_port'],threads=2,clear_untrusted_proxy_headers=True)
            server=create_server(application,host=host,port=options['port'],threads=6,clear_untrusted_proxy_headers=True)
        except OSError as error:
            if central: central.close()
            raise CommandError(f'Puerto ocupado o no disponible: {error}')
        connections.close_all()
        stop=threading.Event()
        if central: threading.Thread(target=central.run,daemon=True,name='central-demo').start()
        thread=threading.Thread(target=worker,args=(stop,),daemon=True,name='outbox-sync');thread.start()
        self.stdout.write(f"React + Django: http://127.0.0.1:{options['port']}")
        self.stdout.write('Demostración local. Boletas/facturas son borradores; no hay emisión SUNAT.')
        try: server.run()
        except KeyboardInterrupt: pass
        finally:
            stop.set();thread.join(timeout=5);server.close()
            if central: central.close()
            connections.close_all()
