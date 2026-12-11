@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Ejecuta INSTALAR.cmd una vez antes de iniciar.
  pause
  exit /b 1
)
echo React + Django: http://127.0.0.1:8520
echo Manten esta ventana abierta mientras uses el sistema.
".venv\Scripts\python.exe" manage.py serve_local
pause
