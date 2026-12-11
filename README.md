# sistema_ventas — florería · primera fase funcional

Prototipo de ventas para florerías, con varios negocios y varias cajas. Desarrollado con **TypeScript, React, Node.js y SQLite**. No requiere Python. La interfaz, el coordinador y el central de prueba se ejecutan localmente; no se ha contratado ni desplegado infraestructura de nube.

## Descargar desde GitHub

El repositorio contiene código fuente; no incluye las bases locales ni las compilaciones. Para iniciar una copia nueva:

```bash
git clone https://github.com/SONUTZ/sistema_ventas.git
cd sistema_ventas
npm ci
npm run check
npm run build
npm test
npm start
```

Después abre **http://127.0.0.1:8520**. La primera ejecución crea los datos ficticios en `runtime/`. El repositorio contiene únicamente código y recursos de demostración; las bases, sesiones y claves se generan localmente. La copia entregada en Descargas conserva también los archivos compilados para usar sus lanzadores.

## Abrir la aplicación

Requisito: **Node.js 22.16 o posterior** (probado con 22.16.0). Esta versión usa `node:sqlite`, experimental en ese runtime, por eso los comandos incluyen `--experimental-sqlite`.

Con la compilación incluida, ejecuta `INICIAR.cmd` o:

```bash
node --experimental-sqlite build/server/start.js
```

Abre **http://127.0.0.1:8520**. El coordinador está en el puerto 8520 y el central de demostración en 8521. Ambos son servicios HTTP independientes con bases de datos distintas y se arrancan juntos dentro del mismo proceso Node en esta primera fase.

Para desarrollar y volver a compilar:

```bash
npm ci
npm run check
npm run build
npm start
```

La aplicación compilada no usa CDN, fuentes externas ni llamadas a servicios comerciales. Una vez instalada y arrancada, la interfaz y el coordinador no necesitan internet.

## Cuentas ficticias

Todas usan la contraseña pública de demostración **`DemoVentas!2026`**. La pantalla de acceso permite seleccionar un perfil y completar sus credenciales.

| Rol | Correo | Alcance |
| --- | --- | --- |
| Proveedor | `proveedor@demo.local` | Consulta los dos negocios, pausa/reactiva sus accesos y controla la simulación del enlace central. |
| Administrador El Sol | `admin.sol@demo.local` | Dos cajas, ventas, inventario, ajustes y anulaciones de su negocio. |
| Caja 01 El Sol | `caja1.sol@demo.local` | Ventas en la caja `sol-1`. |
| Caja 02 El Sol | `caja2.sol@demo.local` | Ventas en la caja `sol-2`. |
| Administrador Norte | `admin.norte@demo.local` | Administración de Florería del Norte. |
| Caja 01 Norte | `caja1.norte@demo.local` | Ventas en la caja `norte-1`. |
| Caja 02 Norte | `caja2.norte@demo.local` | Ventas en la caja `norte-2`. |

Los negocios y productos son ficticios: **Florería El Sol** y **Florería del Norte**. Cada negocio tiene 12 productos y dos cajas. Los accesos de demostración conservan sus correos anteriores.

## Pedidos de florería

- **Mostrador:** entrega inmediata; comprador y teléfono opcionales.
- **Recojo programado:** comprador, teléfono, fecha y hora obligatorios.
- **Delivery:** los datos de recojo más destinatario, teléfono de quien recibe y dirección/referencia obligatorios.
- Ocasión y dedicatoria opcionales, con límites de longitud. Los horarios se registran como hora de Perú.

En el punto de venta, pulsa **Editar** en **Datos del pedido**. Los campos se validan en el navegador y nuevamente en el servidor. Se guardan en la misma transacción que el cobro, aparecen en la ficha/ticket interno, pueden buscarse por comprador o destinatario y se incluyen en el CSV y en la réplica central. Cambiar la dirección con una clave de cobro ya utilizada genera conflicto y no crea otra venta.

La fecha es información del pedido; esta fase no incorpora agenda de capacidad, estados de preparación/entregado, tarifa de reparto, rutas ni seguimiento del repartidor. Tampoco se registran adelantos: el cobro corresponde al total de los productos.

El catálogo distingue **tallos, ramos, arreglos, macetas y complementos**. Los ramos y arreglos son productos terminados con stock propio: vender un ramo no descuenta tallos de otra ficha. La fabricación de arreglos mediante recetas de flores/insumos y el control por lote o caducidad quedan pendientes. Las mermas pueden registrarse con ajuste negativo y motivo.

Al abrir una instalación anterior, una migración transaccional agrega los campos del pedido, archiva los 12 productos generales de demostración y crea un catálogo floral independiente. **No borra las ventas, el stock anterior ni los eventos pendientes.** Las ventas antiguas se muestran sin datos de pedido; no se inventan destinatarios. La migración se registra una sola vez en la auditoría.

Las contraseñas se almacenan con scrypt y sal individual; las sesiones usan tokens aleatorios cuyo hash se guarda en la base. Las cookies son HttpOnly y SameSite=Strict. Estos mecanismos de prueba no sustituyen la configuración comercial de identidades, HTTPS y gestión de dispositivos.

## Tickets, boletas y facturas: preparación de datos

1. Como administrador, abre **Datos del emisor** y completa razón social/nombres del titular, RUC y dirección del negocio. Nombre comercial, correo y teléfono son opcionales. No se solicitan claves SOL ni certificados.
2. En **Punto de venta → Comprobante → Completar**, elige ticket, boleta o factura. Estos datos identifican al comprador y son independientes del destinatario del arreglo floral.
3. Completa los campos que aparecen para ese tipo y guarda la ficha. El sistema vuelve a validarla al confirmar el cobro, utilizando el importe calculado por el servidor.
4. Revisa el documento en la venta y en **Comprobantes y ventas**. Puedes buscar por numeración interna, cliente o DNI/RUC, filtrar por tipo y descargar el TXT.
5. **Imprimir / PDF** abre el diálogo de impresión del navegador; desde allí se puede imprimir o elegir guardar como PDF. El proyecto no envía el documento por correo automáticamente.

| Selección | Campos y controles implementados |
| --- | --- |
| Ticket interno | Cliente y documento de identidad opcionales; medio de pago, fecha, productos e importes desde la venta. |
| Boleta — borrador | Datos completos del emisor. Identificación opcional hasta S/ 700; nombre y tipo/número de identidad obligatorios si supera S/ 700, si se solicita identificar al comprador o si se consigna un documento. |
| Factura — borrador | Emisor completo, RUC del cliente de 11 dígitos, razón social y dirección del cliente. La dirección se exige como regla de captura del proyecto. |
| Datos comunes del cliente | Dirección y correo opcionales salvo la dirección requerida por el flujo de factura. Se admiten DNI, RUC, carné de extranjería y pasaporte según el tipo de documento. |

El DNI se valida con 8 dígitos y el RUC con 11; **no se consulta su existencia, dígito verificador, estado activo/habido ni coincidencia de nombres**. CE/pasaporte tienen una regla de captura de 3 a 12 caracteres alfanuméricos, sujeta a ajustar al proveedor de emisión que se integre. La condición implementada es **contado** (efectivo o transferencia declarada); no hay cuotas a crédito.

Cada documento guarda una copia del emisor y del cliente junto con la venta. Cambiar los datos del negocio después no altera los documentos anteriores. Los números `DEMO-T001-…`, `DEMO-B001-…` y `DEMO-F001-…` son **referencias internas de prueba**, secuenciales por negocio y tipo entre todas sus cajas. No consumen series fiscales. El número anterior de caja se mantiene como referencia de la venta. Las ventas antiguas se conservan sin inventarles datos fiscales.

**Alcance tributario:** el ticket es interno y las boletas/facturas quedan marcadas como borradores sin validez tributaria, tanto en pantalla como al imprimir. No se generan XML firmados, QR fiscal, CDR ni envío a SUNAT/PSE/OSE. Los impuestos y la afectación tributaria por producto no están configurados; los totales actuales son importes comerciales y no se presentan como base imponible ni IGV. Los borradores no acreditan emisión ni crédito fiscal. La sincronización con el central de prueba **no equivale a aceptación por SUNAT**. La anulación local de una venta tampoco tramita notas de crédito ni bajas tributarias.

La preparación de estos formularios se contrastó el 10/12/2026 con [Factura — SUNAT](https://cpe.sunat.gob.pe/tipos_de_comprobantes/factura), [requisitos de factura](https://orientacion.sunat.gob.pe/02-factura) y [comprobantes desde sistemas del contribuyente](https://cpe.sunat.gob.pe/noticias/comprobantes-desde-los-sistemas-del-contribuyente). Antes de activar emisión real habrá que configurar régimen, productos/impuestos, certificados, proveedor y respuestas oficiales.

## Diseño de la demo — actualización visual

La interfaz conserva el tema de florería verde y coral, con una jerarquía visual renovada: cifras del resumen antes del bloque fotográfico, tarjetas de producto ilustradas y una fotografía referencial del ramo de rosas. Los precios y existencias visibles siguen procediendo del mismo catálogo.

- Entradas breves de pantallas, tarjetas y gráficos; revelado de secciones al desplazarse por la portada.
- Transiciones de selección, botones, categorías y tarjetas, con estados de foco visibles.
- Animación de cifras al cambiar su valor; los lectores de pantalla reciben el importe final, no los valores intermedios.
- Desactivación de las animaciones cuando el dispositivo solicita reducir movimiento.
- Menú lateral desplazable para alcanzar todas las opciones en ventanas de poca altura.
- Panel de pedido sin anclaje vertical: se puede recorrer hasta los datos del comprobante y el cobro al desplazar la página.
- Estilos de pantalla separados de la impresión para conservar la presentación de los documentos.

La actualización afecta a `client/` y a esta documentación. No cambia las fórmulas de importes, los permisos, la emisión de borradores, el inventario ni los datos persistidos. Se compilan tanto la aplicación local como la demo pública de consulta. Se verificaron portada, resumen y catálogo en Chrome de escritorio; no se ha probado esta revisión en un teléfono físico ni se ha repetido la impresión desde el navegador.

## Imágenes referenciales en el punto de venta

Se incorporaron las 12 fotos de la carpeta `imagenes/`, sin modificar sus originales: rosa roja (FL-001), rosa blanca (FL-002), girasol (FL-003), tulipán (FL-004), ramo de rosas clásico (FL-005), ramo de girasoles (FL-006), box de rosas premium (FL-007), arreglo floral de mesa (FL-008), orquídea en maceta (FL-009), tarjeta de dedicatoria (FL-010), globo de ocasión (FL-011) y box floral edición especial (FL-012).

Las copias usadas por la aplicación están en `public/products/` y su relación con los SKU se configura en `client/productImages.ts`. Vite las incluye en las compilaciones local y pública de Vercel. No se consultan sitios externos para cargarlas.

Cada foto tiene la etiqueta **Imagen referencial**, texto alternativo y carga diferida. Los ramos, arreglos y complementos se muestran completos dentro del marco; las flores individuales tienen un encuadre de detalle. Si una foto no carga, se presenta la ilustración de respaldo. La asociación se realiza por SKU y conserva el nombre y el precio de cada producto.

## Modo nocturno

El botón de luna/sol alterna entre modo claro y nocturno. Está en la portada, en el acceso y en la barra superior del sistema. La elección se guarda únicamente en `localStorage` del navegador (`sv_theme`), se comparte entre pestañas del mismo origen y se conserva al recargar. Si no hay una elección guardada se sigue el tema del sistema operativo.

Si el almacenamiento está bloqueado, el botón sigue funcionando durante la sesión. `public/theme-init.js` aplica el tema antes de cargar React; no usa servicios externos ni scripts en línea. La preferencia es local y no se envía a la API.

El tema cubre el catálogo, los formularios, el inventario, las tablas y los diálogos. Las fotografías conservan sus colores originales. Los estilos nocturnos se aplican solo a pantalla: la impresión de documentos mantiene su fondo blanco. El modo nocturno también está incluido en la compilación de Vercel.

## Ventanas de edición adaptables

Los diálogos de pedido, comprobante, emisor, inventario, anulación y vista de documentos se muestran en un portal directamente bajo `document.body`. Así su posición fija no depende de las animaciones ni del desplazamiento de la página.

El encabezado y los botones de acción se mantienen fuera del área desplazable. Los campos tienen su propio desplazamiento vertical, con columnas adaptables y una sola columna en pantallas angostas. La altura usa el espacio visual disponible y se actualiza al redimensionar o aparecer el teclado móvil. Se conservan navegación con Tab, cierre y restauración del foco. Los estilos de impresión mantienen el documento completo.

## Frontend y Vercel

La entrada presenta una fotografía floral generada para el proyecto, navegación y un ejemplo interactivo de mostrador/recojo/delivery. El sistema incorpora tema verde y coral, transiciones entre pantallas, interacción en tarjetas y apertura animada de formularios. Las animaciones se desactivan con `prefers-reduced-motion`. No se usan fuentes ni imágenes remotas.

Hay dos compilaciones con funciones distintas:

| Uso | Comando | Salida |
| --- | --- | --- |
| Aplicación operativa local | `npm run build` | `build/` y `dist/` |
| Frontend público de consulta | `npm run build:vercel` | `dist-vercel/` |

La demo pública usa exclusivamente ejemplos ficticios definidos en `client/preview.ts`. No requiere cuenta, no lee SQLite ni llama a la API del coordinador, y deshabilita cobros, ajustes y anulaciones. Sus cifras y estados de sincronización son ilustrativos. Preparar un carrito en ella no crea una venta ni guarda datos del formulario fuera de la memoria de la página.

La aplicación local mantiene la autenticación y las ventas en disco. Publicar el frontend en Vercel **no convierte el coordinador local en un backend de nube** ni permite acceder automáticamente a una red privada desde internet. La API comercial autenticada, HTTPS y el central alojado forman parte de la siguiente fase.

Consulta [PUBLICAR_VERCEL.md](PUBLICAR_VERCEL.md) para la configuración. El repositorio contiene los archivos de publicación; **aún no hay un despliegue de este proyecto confirmado en Vercel**.

## Funciones entregadas

- Acceso validado por el servidor y permisos de proveedor, administrador y cajero.
- Resumen de ventas, tickets, inventario y sincronización.
- Catálogo, búsqueda por nombre/SKU/código y carrito con cantidades enteras.
- Venta con efectivo o transferencia declarada, vuelto y ticket interno y preparación de datos para boleta/factura, con TXT e impresión desde navegador.
- Precio calculado desde la base del servidor, no desde los importes del navegador.
- Venta, detalle, descuento de stock, numeración y evento de sincronización en una sola transacción.
- Anulaciones con motivo, restitución única de stock y conservación del historial.
- Ajustes de inventario con cantidad, responsable y motivo; no se admite stock negativo.
- Historial, filtros, CSV, estado de sincronización y actividad auditable.
- Panel de dos negocios y pausa/reactivación de accesos en el coordinador de demostración.
- Bandeja persistente de eventos, reintentos y recepción central sin duplicados.

La transferencia es una declaración del cajero: no se consulta un banco ni se confirma un pago electrónico. Los precios e importes se calculan en céntimos enteros y se muestran en soles. No se implementan descuentos, cálculo tributario, productos por peso ni conversión de unidades en esta fase.

## Probar varias cajas

En el mismo equipo puedes usar dos perfiles de navegador o un navegador normal y otro privado, iniciando sesión con los dos cajeros del mismo negocio. Las pestañas de un mismo perfil comparten la cookie de sesión. Como alternativa, un administrador puede abrir dos pestañas y seleccionar cajas distintas.

Para una prueba desde dos computadoras conectadas al mismo router:

1. Inicia `INICIAR_LAN_DEMO.cmd` en el equipo coordinador. No ejecutes a la vez el inicio normal con los mismos puertos.
2. En cada caja abre `http://IP-DEL-COORDINADOR:8520` y usa su cuenta.
3. Conserva encendidos el coordinador y la red local. El firewall debe permitir el acceso de esa red; el proyecto no cambia sus reglas automáticamente.

Este modo expone HTTP únicamente como prueba LAN con datos ficticios. No lo publiques en internet ni lo uses con credenciales o transacciones reales. La configuración de HTTPS, instalación y disponibilidad por cliente corresponde a la siguiente fase.

## Probar el corte y la sincronización

1. Ingresa como proveedor y abre **Sincronización**.
2. Pulsa **Simular corte central**. Es una simulación del enlace coordinador-central; no desactiva el internet del equipo.
3. Desde otra sesión de cajero realiza una venta. Se descuenta el inventario compartido y se guarda en disco; queda pendiente de sincronización.
4. Repite un intento de cobro sin cambiar la operación si la respuesta falló: el identificador se conserva y el servidor devuelve la venta original sin descontar stock otra vez.
5. Regresa al proveedor, restaura la conexión y pulsa **Sincronizar ahora**. También hay reintentos automáticos cada cinco segundos.
6. Comprueba que el evento queda confirmado y que el central tiene una sola venta. La anulación genera una versión nueva, no borra ni duplica el ticket.

El box floral edición especial empieza con **una unidad** en cada negocio. Dos cajas del mismo negocio pueden intentar venderlo para verificar que solo una operación tiene éxito.

Una caída real del servicio central también conserva las ventas locales; ese caso está incluido en las pruebas HTTP. Si cae el coordinador o se pierde la conexión LAN entre una caja y él, se bloquea la confirmación de nuevas ventas. No se promete stock compartido coherente entre computadoras totalmente aisladas.

## Persistencia y sincronización

La primera ejecución crea `runtime/`:

```text
runtime/
  coordinator.sqlite     Usuarios, sesiones, negocios, catálogo, stock, ventas, movimientos y bandeja
  central.sqlite         Eventos recibidos y última versión de cada venta
  sync-keys.json         Claves de firma por negocio, generadas localmente
```

SQLite usa WAL, claves foráneas, comprobaciones de stock y `BEGIN IMMEDIATE`. La base del coordinador es la autoridad para el inventario local. Las cajas acceden mediante API; no abren el archivo de base por red.

Cada cobro tiene una clave de idempotencia asociada al negocio y al contenido solicitado. Cambiar el contenido con una clave utilizada se rechaza. Cada evento central tiene identificador, versión y firma HMAC; repetirlo no duplica la recepción. Una versión vieja nunca reemplaza a una anulación nueva. Si el evento fue recibido pero se perdió la respuesta, el reintento se confirma como duplicado y la bandeja puede cerrarse correctamente.

El central de esta fase replica **ventas y sus versiones**. Los ajustes de catálogo/stock y sus permisos viven en el coordinador y no tienen aún sincronización bidireccional. El panel del proveedor conserva la última consulta de ventas centrales para no representar como cero un enlace caído; no es una vista en tiempo real durante el corte.

No borres `runtime/` para reiniciar normalmente. Para conservar una copia manual coherente, detén la aplicación y copia la carpeta completa, incluyendo archivos WAL/SHM si aparecen. No subas bases, sesiones o claves a GitHub. La copia local aún no implementa un servicio de respaldos automáticos ni recuperación administrada.

## Validación

```bash
npm run check
npm run build
npm test
```

Se aprobaron 16 pruebas del núcleo, 7 de comprobantes y 10 de integración HTTP (33 en total). Cubren precios del servidor, transacciones completas, idempotencia y claves en conflicto, último producto, aislamiento entre negocios, permisos por caja, anulaciones, ajustes, sesiones pausadas, persistencia al reabrir, deduplicación central, orden de versiones, cantidades inválidas, solicitudes concurrentes desde dos cajas, corte simulado, caída real del central, respuesta perdida, firmas y origen de escrituras. También verifican campos obligatorios del pedido, calendarios/horarios válidos, conservación de la dedicatoria, envío de la dirección al central y migración del catálogo anterior sin pérdida del historial. Para comprobantes se verifican formatos, campos de factura, umbral de S/ 700 calculado con precios del servidor, emisor por negocio, permisos, datos históricos inmutables, reintentos, secuencias compartidas entre cajas, réplica central y migración compatible con ventas previas.

Las pruebas usan bases temporales; no modifican las bases de demostración. Se revisaron en Chrome la portada en una ventana estrecha y maximizada, el acceso a la demo pública, el resumen, el filtro de ramos, el agregado al carrito y la aparición de los campos obligatorios de delivery. No se completó una venta mediante UI; el registro y sincronización de pedidos sí se probaron por HTTP. Chrome tenía Dark Reader activo, por lo que modificaba los colores mostrados. La compatibilidad en un teléfono físico no se ha probado.

## Estructura

```text
client/                Interfaz React y estilos
server/core.ts         Persistencia, permisos y transacciones
server/http.ts         API y archivos de la aplicación
server/central.ts      Recepción autenticada y deduplicada de eventos
server/sync.ts         Bandeja, reintentos y consulta de la réplica
server/start.ts        Arranque de los dos servicios locales
shared/types.ts        Contratos TypeScript
shared/florist.ts      Validación compartida de pedidos
shared/catalog.ts      Catálogo floral ficticio
client/Welcome.tsx     Portada e interacción por modalidad
client/floral.css      Diseño floral y animaciones accesibles
client/preview.ts      Demo pública de consulta para Vercel
client/BillingForm.tsx  Ficha del comprador y configuración del emisor
client/BillingDetails.tsx Documento visible e imprimible
shared/billing.ts      Contratos y validación de comprobantes
vercel.json            Compilación y publicación del frontend
tests/                 Pruebas de núcleo e integración
build/                 Servidor compilado
dist/                  Interfaz compilada
INICIAR.cmd            Inicio local
INICIAR_LAN_DEMO.cmd    Prueba desde varias computadoras
```

## Siguiente fase comercial

El prototipo valida la base; **no está listo para venderse como servicio comercial**. Quedan por construir y validar el alojamiento del central con PostgreSQL y aislamiento reforzado, el alta de clientes, las identidades reales, HTTPS, registro y revocación de equipos, despliegue de coordinadores por sucursal, políticas de sincronización bidireccional, respaldos automáticos, monitoreo, actualizaciones e instalación. El portal del proveedor podrá publicarse por separado en Vercel; la base local y el coordinador no se sustituyen con una web estática.

No existe integración tributaria ni emisión legal de boletas o facturas: el ticket entregado identifica expresamente su carácter interno y ficticio. Esas integraciones requieren un alcance independiente.
