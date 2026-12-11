@echo off
cd /d "%~dp0"
python --version
if errorlevel 1 goto error
node --version
if errorlevel 1 goto error
if not exist ".venv\Scripts\python.exe" python -m venv .venv
if errorlevel 1 goto error
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto error
call npm ci
if errorlevel 1 goto error
call npm run build
if errorlevel 1 goto error
echo Instalacion lista. Ejecuta INICIAR.cmd.
pause
exit /b 0
:error
echo No se completo la instalacion. Revisa Python 3.13, Node 22.16 o posterior e internet.
pause
exit /b 1
