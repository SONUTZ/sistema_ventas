@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Ejecuta INSTALAR.cmd una vez antes de iniciar.
  pause
  exit /b 1
)
if not defined DJANGO_ALLOWED_HOSTS (
  echo Define DJANGO_ALLOWED_HOSTS con localhost,127.0.0.1 y la IP LAN de este equipo.
  echo Consulta README.md para el ejemplo.
  pause
  exit /b 1
)
echo Prueba LAN con datos ficticios. El coordinador debe permanecer encendido.
".venv\Scripts\python.exe" manage.py serve_local --lan
pause
