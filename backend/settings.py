import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get('SV_DATA_DIR', BASE_DIR / 'runtime')).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)
key_path = DATA_DIR / 'django-secret.key'
try:
    with key_path.open('x', encoding='ascii') as file:
        file.write(secrets.token_hex(48))
except FileExistsError:
    pass
SECRET_KEY = os.environ.get('DJANGO_SECRET_KEY') or key_path.read_text(encoding='ascii')
DEBUG = False
ALLOWED_HOSTS = os.environ.get('DJANGO_ALLOWED_HOSTS', '127.0.0.1,localhost,testserver').split(',')
ROOT_URLCONF = 'backend.urls'
WSGI_APPLICATION = 'backend.wsgi.application'
INSTALLED_APPS = ['ventas']
MIDDLEWARE = ['django.middleware.security.SecurityMiddleware', 'ventas.middleware.BrowserSecurity']
DATABASES = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': DATA_DIR / 'django.sqlite3',
    'OPTIONS': {'timeout': 20, 'transaction_mode': 'IMMEDIATE'},
    'TEST': {'NAME': DATA_DIR / 'test-django.sqlite3'}}}
DEFAULT_AUTO_FIELD = 'django.db.models.AutoField'
TIME_ZONE = 'America/Lima'
USE_TZ = True
APPEND_SLASH = False
DATA_UPLOAD_MAX_MEMORY_SIZE = 65536
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = 'DENY'
CENTRAL_URL = os.environ.get('SV_CENTRAL_URL', 'http://127.0.0.1:8521')
SESSION_COOKIE_SECURE = os.environ.get('SV_HTTPS') == '1'
