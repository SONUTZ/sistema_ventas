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

## Pedidos pendientes sin conexión — primera etapa

Los accesos rápidos de Administrador Norte, Caja 01 Norte y Caja 02 Norte se retiraron de la pantalla de acceso. Se conservan los negocios, usuarios e históricos anteriores; ocultar las tarjetas no elimina cuentas ni modifica permisos.

En Punto de venta, **Guardar pedido pendiente** guarda productos y datos de entrega en IndexedDB de ese navegador. El guardado solo se confirma cuando termina la transacción local. No solicita registrar dinero recibido, no registra una venta, no emite un documento y no reserva stock. El pedido se conserva al recargar o cerrar y abrir ese mismo navegador; el modo privado, borrar datos del sitio o falta de espacio pueden impedir su conservación. La pantalla Pedidos pendientes permite descargar un respaldo JSON de los pedidos locales.

El catálogo y la identidad básica de la última sesión válida se conservan durante cuatro horas desde la última consulta autorizada. No se guardan contraseñas, tokens, históricos de ventas, auditoría ni réplica central. El acceso de proveedor no habilita esta vista local. Una respuesta 401/403 invalida la copia del catálogo; los pedidos sin enviar se conservan asociados a su usuario y negocio, para recuperarlos al iniciar sesión con esa cuenta.

Al reconectar y autenticar la misma cuenta se envían automáticamente los pedidos. Django vuelve a comprobar negocio, usuario, caja, formatos y productos. Una clave repetida con el mismo contenido devuelve el mismo pedido; un contenido diferente requiere revisión. El navegador elimina la copia local únicamente después de recibir la confirmación de la misma clave y negocio. Los errores de red conservan la cola y se reintentan; un conflicto queda marcado para revisión.

En **Pedidos pendientes**, los pedidos recibidos por Django pueden revisarse en el carrito. Se mantienen en estado pendiente hasta que una persona confirma el cobro con conexión. Django recalcula precios, comprueba existencias y convierte el pedido una sola vez dentro de la misma transacción de venta. El precio observado sin conexión es solo referencial. La nueva tabla `offline_orders` se crea con la migración `0002_offlineorder` y no altera ventas históricas.

La compilación local genera `sw.js`: precarga únicamente HTML, JavaScript, CSS, imágenes e iconos. No intercepta ni almacena respuestas de `/api/`. Después de completar la primera carga y activar el trabajador, la aplicación puede abrirse sin red. Esto requiere **localhost o HTTPS**; en otra computadora que accede por una IP LAN con HTTP, el navegador no habilita el service worker. Para abrir desde esas cajas sin red se debe preparar HTTPS confiable por dispositivo. La instalación inicial y las actualizaciones requieren conexión al coordinador. La demo pública de Vercel mantiene su modo de consulta y no registra pedidos locales.

Esta etapa permite preparar pedidos, no vender con inventario garantizado entre cajas aisladas. La asignación de cupos de stock por caja y los cobros autónomos quedan fuera de esta etapa. Verifica con dos equipos reales antes de usarlo en operación.

Pruebas del almacenamiento del navegador y del service worker generado:

```powershell
npm run build
npm run test:offline
npm test
```

## GitHub Pages

La demo pública se publica en https://sonutz.github.io/sistema_ventas/ con el flujo `.github/workflows/pages.yml`. En Settings → Pages, Source debe ser **GitHub Actions**. El flujo instala dependencias, ejecuta `npm run build:pages` y publica solamente `dist-pages/`. No publica archivos Python, bases, claves ni el código fuente TypeScript sin compilar.

La ruta de compilación es `/sistema_ventas/`; las fotos, iconos, portada y recursos React siguen esa ruta. El acceso usa datos ficticios y los cobros siguen deshabilitados. Pages aloja una demo estática: la API operativa Django se inicia localmente o requiere alojamiento separado. Vercel conserva su comando `build:vercel` y la instalación local conserva `npm run build`.

## Medios de pago declarados

El punto de venta permite seleccionar Efectivo, Transferencia, Yape, Tarjeta de crédito o Tarjeta de débito. La opción se conserva con la venta y aparece en la ficha del comprobante, impresión/PDF, TXT, historial y exportación CSV.

Solamente Efectivo solicita monto recibido y calcula vuelto. Para Transferencia, Yape y tarjetas, Django registra el total de la venta como importe declarado y vuelto cero. El cajero debe verificar el abono o la aprobación en el proveedor/POS antes de confirmar. La aplicación no consulta Yape ni bancos, no ejecuta cargos y no solicita PAN, CVV, vencimiento ni claves. Usar tarjeta de crédito no crea una cuenta por cobrar a cuotas dentro de la florería; la venta mantiene su condición de contado.

La migración `0003` amplía el campo de medio de pago y conserva las ventas anteriores. Los pedidos sin conexión siguen siendo pedidos sin cobro; el medio se selecciona al revisar el carrito con el coordinador conectado.

## Perfiles en la demo pública

GitHub Pages y Vercel muestran cuatro perfiles de ejemplo: Proveedor del servicio, Administrador El Sol, Caja 01 El Sol y Caja 02 El Sol. Selecciona una tarjeta y pulsa **Explorar perfil seleccionado**. Cada perfil cambia la vista y el rol; las cajas muestran únicamente su caja asignada en el selector. Cerrar sesión permite elegir otro perfil.

Es una simulación de navegación con información ficticia: no consulta Django, no autentica cuentas reales, no registra ventas ni permite cambios. Los tres accesos rápidos de Norte siguen ocultos. En la instalación local se mantienen la contraseña y las validaciones del servidor.
