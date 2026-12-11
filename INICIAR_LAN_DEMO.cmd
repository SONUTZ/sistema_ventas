@echo off
cd /d "%~dp0"
echo Modo de prueba en red local. Usa solo datos ficticios.
echo Otras cajas: http://IP-DEL-COORDINADOR:8520
echo El equipo coordinador debe permanecer encendido.
node --experimental-sqlite build/server/start.js --lan
pause
