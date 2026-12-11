@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Necesitas Node.js 22.16 o posterior.
  pause
  exit /b 1
)
if not exist "build\server\start.js" (
  echo Primero ejecuta npm ci y npm run build en esta carpeta.
  pause
  exit /b 1
)
echo Sistema Ventas: http://127.0.0.1:8520
echo Mantén esta ventana abierta mientras uses el sistema.
node --experimental-sqlite build/server/start.js
pause
