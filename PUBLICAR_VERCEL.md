# Publicar el frontend de la florería

Vercel publicará la portada y la demo **de consulta con datos ficticios**. La instalación local mantiene el cobro, la persistencia y la sincronización del prototipo. No se suben bases de datos, sesiones ni claves.

## Configuración incluida

| Campo | Valor |
| --- | --- |
| Framework | Vite |
| Build Command | `npm run build:vercel` |
| Output Directory | `dist-vercel` |
| Install Command | `npm ci` |
| Root Directory | Carpeta que contiene `package.json` y `vercel.json` de `sistema_ventas` |

`vercel.json` define la compilación, el directorio y la navegación SPA. `.env.public` contiene únicamente la bandera pública `VITE_PUBLIC_PREVIEW=true`; no contiene secretos. `.vercelignore` excluye `runtime/`, bases SQLite, dependencias instaladas y otras salidas de compilación.

## Validar antes de publicar

```bash
npm ci
npm run check
npm run build:vercel
npm run preview:vercel
```

Abre `http://127.0.0.1:8523`. La portada debe mostrar **Demo pública**, y al entrar se debe ver **Demo pública de consulta**. Los cobros, ajustes y anulaciones no deben estar disponibles.

## Publicación con una cuenta conectada

1. Conectar la integración de Vercel o iniciar una sesión autorizada del CLI.
2. Importar `SONUTZ/sistema_ventas` desde GitHub con la raíz del repositorio como Root Directory. Al ser privado, Vercel necesita que su propietario conceda acceso a ese repositorio. También se puede publicar desde una copia local autorizada con el CLI.
3. Conservar los valores de compilación de la tabla y publicar el frontend.
4. Verificar que el despliegue termina correctamente y conservar la URL devuelta por Vercel.

No hace falta contratar servicios de pago para preparar estos archivos. Si la cuenta pide una contratación o un cambio de plan, revisarlo con el propietario antes de continuar.

## Alcance

La bandera de vista pública no reemplaza permisos de servidor: en esa compilación **no se publica ningún backend**. Los ejemplos ya son información pública y ficticia. La compilación operativa local valida cada operación en el servidor y exige sesión.

La demo pública no promete trabajo sin internet: la operación LAN se usa abriendo el coordinador local en `http://IP-DEL-COORDINADOR:8520`. Una futura API alojada permitirá construir un portal operativo por internet con cuentas y almacenamiento persistente.

Referencias: [Vite en Vercel](https://vercel.com/docs/frameworks/frontend/vite), [configuración de compilación](https://vercel.com/docs/builds/configure-a-build) y [vercel.json](https://vercel.com/docs/project-configuration/vercel-json).
