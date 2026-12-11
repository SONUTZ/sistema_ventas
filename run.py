"""Run Django with this project's isolated Python environment, including npm start."""
import os
import sys
from pathlib import Path
root=Path(__file__).resolve().parent
python=root/'.venv'/('Scripts/python.exe' if os.name=='nt' else 'bin/python')
if not python.is_file():
    raise SystemExit('Primero ejecuta INSTALAR.cmd o crea .venv e instala requirements.txt.')
os.execv(str(python),[str(python),str(root/'manage.py'),*sys.argv[1:]])
