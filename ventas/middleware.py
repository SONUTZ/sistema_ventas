from urllib.parse import urlsplit
from django.http import JsonResponse

class BrowserSecurity:
    def __init__(self,get_response): self.get_response=get_response
    def __call__(self,request):
        response=None
        if request.path.startswith('/api/') and request.method=='POST':
            origin=request.headers.get('Origin')
            if request.headers.get('Sec-Fetch-Site')=='cross-site' or origin and urlsplit(origin).netloc!=request.get_host():
                response=JsonResponse({'error':'Origen no permitido.'},status=403)
            elif request.content_type!='application/json':
                response=JsonResponse({'error':'Se requiere JSON.'},status=415)
        response=response or self.get_response(request)
        response['X-Frame-Options']='DENY'
        response['Content-Security-Policy']="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
        response['Cache-Control']='no-store' if request.path.startswith('/api/') else 'no-cache'
        return response
