# sistema_ventas — React + Django

Sistema de demostración para florerías con dos negocios, dos cajas por negocio, inventario compartido, pedidos de mostrador/recojo/delivery y comprobantes internos. La interfaz usa **React + TypeScript + Vite**. La API, las reglas de negocio y la persistencia usan **Python + Django 5.2 + SQLite**. Waitress sirve la aplicación local en Windows. Node.js se usa únicamente para desarrollar y compilar React.

## Abrir la instalación entregada

Ejecuta `INICIAR.cmd` y abre **http://127.0.0.1:8520**. Mantén abierto el proceso mientras uses las cajas. `npm start` también inicia Django mediante el Python de `.venv`.

## Instalar una copia nueva

Requisitos probados: Python 3.13 y Node.js 22.16, con npm. Ejecuta `INSTALAR.cmd` una vez; necesita internet para descargar dependencias. Alternativa manual en Windows:

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
npm ci
npm run build
npm run check
npm test
npm start
```

Linux/macOS: usa `.venv/bin/python` para instalar dependencias. Los comandos npm usan `python run.py`, que selecciona el intérprete de `.venv`. El servidor migra el esquema y crea datos ficticios solamente si la base está vacía.

## Datos existentes y migración desde la versión Node

La base activa es **`runtime/django.sqlite3`**. `coordinator.sqlite` se conserva como origen histórico y no vuelve a recibir escrituras. Al iniciar por primera vez, `import_legacy` toma una copia coherente con SQLite Backup, guarda un respaldo en `runtime/backups/` e importa usuarios, sesiones, cajas, productos, ventas, líneas, movimientos, operaciones de idempotencia, secuencias, comprobantes, auditoría, configuración y bandeja de sincronización.

La importación es transaccional: comprueba conteos, stock y contenido histórico de ventas antes de registrar `legacy_import_v1`. No mezcla dos instalaciones que ya tengan datos y no se repite en cada arranque. Las contraseñas antiguas scrypt siguen funcionando; después de un acceso correcto se actualizan al formato PBKDF2 de Django. Las sesiones existentes conservan su vencimiento.

El central conserva `runtime/central.sqlite` y las claves de firma existentes de `sync-keys.json`. Los recibos y versiones de la réplica siguen siendo independientes de la base del coordinador. No ejecutes simultáneamente el servidor anterior y Django: los cambios nuevos se guardan únicamente en Django. Volver a la base anterior después de registrar nuevas operaciones exigiría reconciliar esos cambios.

`SV_DATA_DIR` permite elegir otra carpeta de datos. No borres `runtime/` para reiniciar normalmente y no lo subas a GitHub. Para un respaldo manual, detén el coordinador y conserva toda esa carpeta; el respaldo de importación no sustituye un servicio de copias periódicas.

## Cuentas ficticias

Contraseña pública de demostración para todas las cuentas: **`DemoVentas!2026`**.

| Cuenta | Rol |
| --- | --- |
| `proveedor@demo.local` | Proveedor: consulta negocios, pausa/reactiva y simula el enlace central |
| `admin.sol@demo.local` | Administrador de Florería El Sol |
| `caja1.sol@demo.local`, `caja2.sol@demo.local` | Cajeros de El Sol, cada uno asignado a su caja |
| `admin.norte@demo.local` | Administrador de Florería del Norte |
| `caja1.norte@demo.local`, `caja2.norte@demo.local` | Cajeros del Norte |

## Operaciones y controles

- Django valida sesiones HttpOnly/SameSite, negocio activo, rol y caja asignada. La protección de escrituras exige JSON y rechaza orígenes de navegador distintos; hay limitación de intentos de acceso.
- Los precios se leen de la base, en céntimos enteros. La transacción `IMMEDIATE` y el descuento condicional impiden vender dos veces la última unidad; no se permiten existencias negativas.
- Venta, líneas, stock, numeración, clave de idempotencia y evento pendiente se guardan en una única transacción. Reintentar la misma operación devuelve la venta anterior; cambiar su contenido con la misma clave produce un conflicto.
- Solo el administrador del negocio ajusta stock o anula. La anulación restituye unidades una sola vez y conserva el historial y los documentos anteriores.
- El proveedor consulta los negocios, pero no realiza cobros. El negocio pausado no puede operar; sus usuarios aún pueden cerrar sesión.
- La transferencia es declarada por el cajero: no hay consulta de pagos bancarios, pasarela de tarjetas ni emisión tributaria.

## Pedidos y comprobantes

Mostrador admite comprador anónimo. Recojo exige comprador, teléfono, fecha y hora. Delivery añade destinatario, teléfono y dirección; todos los horarios de programación se interpretan como hora de Perú. Ocasión y dedicatoria son opcionales. Los datos se validan de nuevo en Python, se guardan con la venta y llegan a la réplica central.

Ticket es un documento interno. **Boleta y factura son borradores sin validez tributaria**: no se generan XML firmados, CDR, QR fiscal ni envío a SUNAT/PSE. El administrador configura los datos del emisor. Factura requiere RUC, razón social y dirección del cliente; la boleta exige identificación al superar S/ 700 o cuando se solicita identificar al comprador. DNI/RUC se validan por formato; no se consulta su existencia ni estado. Se mantiene una copia del emisor y del comprador por venta. Los números `DEMO-T001`, `DEMO-B001` y `DEMO-F001` son secuencias internas compartidas por las cajas de cada negocio.

La ficha de la venta ofrece TXT e impresión/PDF mediante el navegador. El correo se guarda como contacto; no se envían mensajes automáticamente. Tampoco se implementan cálculo tributario, adelantos, descuentos, reparto, recetas de arreglos o caducidad por lote.

## Interfaz conservada

Las 12 fotos de `imagenes/` se copian sin modificar a `public/products/` y se relacionan por SKU en `client/productImages.ts`. Las tarjetas muestran texto alternativo, carga diferida y una ilustración de respaldo. Los colores de las fotografías se conservan al activar el modo nocturno.

El botón de luna/sol está disponible en portada, acceso y sistema. La elección se conserva en el navegador. Las animaciones respetan la preferencia de reducir movimiento. Los formularios usan un portal bajo `document.body`: encabezado y Guardar quedan separados de los campos desplazables; la altura se adapta al espacio visible y los campos usan una columna en pantallas angostas. La compatibilidad en un teléfono físico y la impresión de esta migración requieren verificación manual.

## Sincronización y trabajo sin internet

El comando `serve_local` inicia dos listeners: coordinador **8520** y central de prueba **8521**. Un trabajador Python revisa la bandeja cada cinco segundos. Firma los eventos con HMAC, reintenta fallos, conserva versiones y deduplica eventos confirmados. El central acepta una repetición idéntica y rechaza una versión con contenido distinto. La vista del central usa la última copia disponible y la actualiza mediante el trabajador.

Desde Sincronización, el proveedor puede simular una caída del enlace central. Las ventas siguen guardándose en el coordinador y se envían al restaurar el enlace. Si se apaga el coordinador o se pierde la red local entre una caja y ese equipo, no se confirman ventas nuevas. No se promete stock coherente entre computadoras totalmente aisladas.

Para pruebas LAN en PowerShell, reemplaza la IP por la del equipo principal:

```powershell
$env:DJANGO_ALLOWED_HOSTS='127.0.0.1,localhost,192.168.1.20'
.venv\Scripts\python.exe manage.py serve_local --lan
```

Las cajas abren `http://192.168.1.20:8520`. Este modo es una prueba HTTP con datos ficticios. La aplicación no modifica el firewall. `SV_PORT` y `SV_CENTRAL_PORT` cambian los puertos. `SV_CENTRAL_URL` permite conectar un central desplegado por separado; su alojamiento, HTTPS, gestión de claves y configuración comercial requieren una fase adicional.

## Desarrollo, pruebas y Vercel

```powershell
npm run check
npm test
npm run build
npm run build:vercel
```

Las pruebas Django usan una base de prueba separada y cubren permisos, aislamiento, formatos, importación, concurrencia, stock, idempotencia, anulaciones, comprobantes y sincronización. `npm run dev` inicia Vite en 8522, con proxy de `/api` a Django en 8520; inicia antes el backend con `npm run dev:backend` en otra terminal.

Vercel sigue publicando únicamente el frontend público de consulta con datos ficticios (`dist-vercel/`). No aloja el coordinador local ni accede a SQLite. La aplicación operativa usa la API Django local y requiere sesión. Consulta [PUBLICAR_VERCEL.md](PUBLICAR_VERCEL.md).

## Estructura

| Elemento | Función |
| --- | --- |
| `client/`, `shared/` | React, estilos y contratos/validación del navegador |
| `backend/` | Configuración, rutas y aplicación WSGI de Django |
| `ventas/models.py`, `ventas/migrations/` | Modelos ORM, restricciones y esquema versionado |
| `ventas/services.py` | Transacciones, permisos y reglas de negocio |
| `ventas/validation.py` | Validaciones autoritativas de Python |
| `ventas/views.py`, `ventas/middleware.py` | API JSON, cookies, archivos y protección de escrituras |
| `ventas/sync.py` | Trabajador, firmas, reintentos y central independiente |
| `ventas/management/commands/` | Inicio, datos de ejemplo e importación del legado |
| `ventas/tests.py` | Pruebas Django y concurrencia |
| `requirements.txt`, `.venv/` | Dependencias Python fijadas y entorno local excluido de Git |
| `dist/` | React compilado, servido por Django |
| `runtime/` | Datos y claves locales, excluidos de Git |

El prototipo no es todavía un servicio comercial: faltan alta y mantenimiento de clientes, despliegue administrado, HTTPS, identidades reales, copias periódicas, monitoreo y emisión tributaria. El cambio a Django no presenta esas funciones como terminadas.
