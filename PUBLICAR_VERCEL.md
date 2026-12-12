# Frontend React en Vercel y API Django

El repositorio contiene dos componentes: React para la interfaz y Django para la operación del coordinador. **La configuración de Vercel publica solamente la demo pública de consulta**, con ejemplos ficticios y sin acceso a bases, claves ni API operativa.

| Configuración de Vercel | Valor |
| --- | --- |
| Framework | Vite |
| Install Command | `npm ci` |
| Build Command | `npm run build:vercel` |
| Output Directory | `dist-vercel` |
| Root Directory | Raíz de `sistema_ventas` |

`VITE_PUBLIC_PREVIEW=true` está en `.env.public`. No es un secreto. La compilación pública no permite cobrar, ajustar inventario ni anular ventas; sus formularios se mantienen únicamente en memoria.

## Validar y publicar la demo

```powershell
npm ci
npm run build:vercel
npm run preview:vercel
```

Abre `http://127.0.0.1:8523`, entra a la demo y verifica el rótulo de consulta. Importa `SONUTZ/sistema_ventas` en Vercel con los valores de la tabla. Conserva la URL devuelta por un despliegue correcto. Esta migración no ejecuta una publicación ni confirma un despliegue nuevo de Vercel.

## API operativa

En la instalación local, Django y Waitress sirven tanto `/api/` como los archivos React de `dist/`, con un único origen y cookies de sesión. `npm start` ejecuta `python run.py serve_local`; Node no procesa ventas.

Para publicar una interfaz operativa en internet se necesita alojar Django por separado, preparar el dominio/origen de la API, HTTPS, cookies/CSRF y el mecanismo de comunicación con cada coordinador. La configuración actual conserva el alcance local: no expone SQLite ni la red del cliente. No basta cambiar la bandera de vista pública para disponer de un backend de nube.

`runtime/`, `.venv/`, claves y bases están excluidos de Git y del paquete Vercel. La instalación y operación local se documentan en [README.md](README.md).

## GitHub Pages

La demo pública se publica en https://sonutz.github.io/sistema_ventas/ con el flujo `.github/workflows/pages.yml`. En Settings → Pages, Source debe ser **GitHub Actions**. El flujo instala dependencias, ejecuta `npm run build:pages` y publica solamente `dist-pages/`. No publica archivos Python, bases, claves ni el código fuente TypeScript sin compilar.

La ruta de compilación es `/sistema_ventas/`; las fotos, iconos, portada y recursos React siguen esa ruta. El acceso usa datos ficticios y los cobros siguen deshabilitados. Pages aloja una demo estática: la API operativa Django se inicia localmente o requiere alojamiento separado. Vercel conserva su comando `build:vercel` y la instalación local conserva `npm run build`.
