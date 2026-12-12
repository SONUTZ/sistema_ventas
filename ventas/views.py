import json
import logging
import mimetypes
import threading
import time
from django.conf import settings
from django.core.exceptions import RequestDataTooBig
from django.http import FileResponse, JsonResponse
from django.db import OperationalError
from . import services as service
from .validation import AppError, require

attempts={}
attempt_lock=threading.Lock()

def api(request,path):
    try:
        require(request.method in ['GET','POST'],'Método no permitido.',405)
        if path=='health' and request.method=='GET': return JsonResponse({'ok':True,'mode':'react-django-local-coordinator','backend':'Django'})
        data={}
        if request.method=='POST':
            require(len(request.body)<=65536,'Solicitud demasiado grande.',413)
            data=json.loads(request.body)
            require(isinstance(data,dict),'Se requiere un objeto JSON.')
        token=request.COOKIES.get('sv_session','')
        if path=='login' and request.method=='POST':
            ip=request.META.get('REMOTE_ADDR','unknown')
            with attempt_lock:
                instant=time.monotonic()
                for address in list(attempts):
                    if instant-attempts[address][0]>60: attempts.pop(address,None)
                start,count=attempts.get(ip,(instant,0));require(count<15,'Demasiados intentos. Espera un minuto.',429);attempts[ip]=(start,count+1)
            new_token,user=service.login(data.get('email'),data.get('password'))
            with attempt_lock: attempts.pop(ip,None)
            response=JsonResponse({'user':service.principal(user)})
            response.set_cookie('sv_session',new_token,max_age=43200,httponly=True,samesite='Strict',secure=settings.SESSION_COOKIE_SECURE)
            return response
        if path=='logout' and request.method=='POST':
            service.logout(token);response=JsonResponse({'ok':True});response.delete_cookie('sv_session',samesite='Strict');return response
        user=service.authenticate(token)
        if path=='offline-orders':
            from .offline_orders import receive_order, list_orders
            if request.method=='GET': return JsonResponse({'orders':list_orders(user)})
            if request.method=='POST': return JsonResponse({'order':receive_order(user,data)})
        if path=='snapshot' and request.method=='GET': return JsonResponse(service.snapshot(user,request.GET.get('tenant')))
        if request.method=='POST':
            if path=='sales': return JsonResponse({'sale':service.checkout(user,data)})
            if path=='sales/void': return JsonResponse({'sale':service.void_sale(user,data.get('id'),data.get('reason'))})
            if path=='issuer': return JsonResponse({'issuer':service.save_issuer(user,data)})
            if path=='stock': service.adjust_stock(user,data.get('id'),data.get('delta'),data.get('reason'));return JsonResponse({'ok':True})
            if path=='tenant/status': service.toggle_tenant(user,data.get('id'),data.get('status'));return JsonResponse({'ok':True})
            if path=='sync/run':
                from .sync import synchronize
                return JsonResponse(synchronize(None if user.role=='provider' else user.tenant_id))
            if path=='sync/connection':
                require(user.role=='provider','Solo el proveedor controla la simulación.',403)
                require(type(data.get('enabled')) is bool,'Estado inválido.')
                service.setting('sync_enabled',str(data['enabled']).lower());service.audit(None,'connection_simulated',user.name,'Conexión restaurada.' if data['enabled'] else 'Corte central simulado.')
                return JsonResponse({'ok':True})
        raise AppError(404,'Ruta no encontrada.')
    except AppError as error: return JsonResponse({'error':str(error)},status=error.status)
    except (json.JSONDecodeError,UnicodeDecodeError): return JsonResponse({'error':'JSON inválido.'},status=400)
    except RequestDataTooBig: return JsonResponse({'error':'Solicitud demasiado grande.'},status=413)
    except OperationalError:
        logging.exception('Error de base de datos')
        return JsonResponse({'error':'El coordinador está ocupado. Reintenta con la misma operación.'},status=503)
    except Exception:
        logging.exception('Error del coordinador Django')
        return JsonResponse({'error':'No se pudo completar la operación. Revisa el coordinador local.'},status=500)

def frontend(request,path):
    if request.method not in ['GET','HEAD']: return JsonResponse({'error':'Método no permitido.'},status=405)
    root=(settings.BASE_DIR/'dist').resolve()
    destination=(root/path).resolve()
    if not destination.is_relative_to(root): return JsonResponse({'error':'Ruta no permitida.'},status=403)
    if destination.is_dir(): destination=destination/'index.html'
    if not destination.is_file():
        if destination.suffix: return JsonResponse({'error':'Archivo no encontrado.'},status=404)
        destination=root/'index.html'
    if not destination.is_file(): return JsonResponse({'error':'Compila la interfaz con npm run build.'},status=503)
    mime='application/manifest+json' if destination.suffix=='.webmanifest' else mimetypes.guess_type(destination)[0] or 'application/octet-stream'
    response=FileResponse(destination.open('rb'),content_type=mime)
    if destination.name=='sw.js': response['Service-Worker-Allowed']='/'
    return response
