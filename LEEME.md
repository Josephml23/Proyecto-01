# Óptica Azul: sitio web, panel de gerencia y panel del programador

## Cómo encenderlo

```bash
npm install
npm run dev
```

`npm run dev` compila el front end, enciende el servidor y **vuelve a compilar solo** cada vez que cambias algo en `public/` o `src/` (y reinicia el servidor si cambias `server/`).

| Página | Dirección |
| --- | --- |
| Sitio público | http://localhost:3000 |
| Panel de gerencia (productos) | http://localhost:3000/admin |
| Panel del programador (fallas y registro) | http://localhost:3000/programador |
| Política de privacidad / cookies | /privacidad · /cookies |
| Estado del servidor (para monitores) | /salud |

Los paneles no tienen enlace en el sitio. Las contraseñas iniciales están en `data/clave-inicial.txt`; **al entrar por primera vez se pide cambiarlas**. También se pueden cambiar desde la terminal:

```bash
npm run clave -- "nueva-clave-de-gerencia1"
npm run clave -- --programador "nueva-clave-del-programador1"
```

## Productos

Los modelos que carga la gerente se guardan en la **base de datos** y aparecen en el sitio al instante. **No hace falta compilar** al subir un producto: el build solo se ocupa del código (HTML, CSS, JS e imágenes del diseño).

Cada modelo admite hasta 8 fotos; la primera es la principal y es la que WhatsApp muestra al consultar (enlace `/modelo/<id>`).

## Build (front end comprimido)

```bash
npm run build
```

Genera `dist/`: JS, CSS y HTML minificados **sin source maps**, archivos con un código en el nombre (caché de 1 año) y copias comprimidas `.br`/`.gz`. El servidor sirve `dist/` si existe. `npm start` compila antes de arrancar.

El código que corre en el navegador siempre se puede ver; por eso **nunca hay claves en el front end**. Las contraseñas viven cifradas (scrypt) en la base de datos del servidor.

## Estructura

- `server.js` — arranque, enrutado, límites de solicitudes y registro de cada petición.
- `server/config.js` — configuración (variables de entorno, ver `.env.example`).
- `server/db.js` — base de datos SQLite (incluida en Node). Lo público solo lee la vista `productos_publicos`; escribir exige rol de gerencia.
- `server/seguridad.js` — contraseñas, sesiones, encabezados, protección CSRF, rate limiting y validación de fotos.
- `server/monitoreo.js` — registro de eventos (30 días), Sentry y alertas ntfy.
- `server/web.js` — archivos estáticos con caché, ETag y compresión.
- `server/rutas.js` — API del catálogo, del panel de gerencia y del panel del programador.
- `public/` — fuentes del front end. `src/*.css` — estilos Tailwind v4.
- `seed/` — modelos de ejemplo que se cargan si la base está vacía.
- `data/` — base de datos y fotos subidas (no se sube a Git).

## Usar tu computadora como servidor

Doble clic en **«Óptica Azul»** del escritorio: enciende la página, abre el túnel y muestra la dirección pública. Para llevarla a otra PC usa `Preparar para otra PC.bat`. Detalles en [docs/LLEVAR-A-OTRA-PC.md](docs/LLEVAR-A-OTRA-PC.md).

## Monitoreo

Ver [docs/MONITOREO.md](docs/MONITOREO.md): Sentry, alertas al celular y monitor de caídas.

## Publicar

Ver [docs/PUBLICAR.md](docs/PUBLICAR.md): Railway, dominio opticaazul.pe y Cloudflare.

## Fotos

Las fotos del héroe, de lunas y del catálogo de ejemplo tienen licencia abierta. Los créditos están en el pie de la página y en `public/data/creditos.txt`. Reemplázalas por fotos propias cuando las tengas.
