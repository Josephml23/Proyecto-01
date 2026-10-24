# Publicar Óptica Azul en opticaazul.pe

## Escalabilidad elegida

**Un servidor + Cloudflare delante.** Para el tráfico de una óptica es lo más eficiente: Cloudflare (gratis) entrega desde su red las fotos, el CSS y el JS, que tienen caché de 1 año gracias a los nombres con código, y protege contra ataques. El servidor solo atiende el HTML, el catálogo (con caché en memoria y ETag) y los paneles.

La aplicación ya está preparada para eso:
- Datos y fotos en una carpeta persistente (`DATA_DIR`), separados del código.
- Compresión brotli/gzip, caché y respuestas 304.
- Apagado ordenado (`SIGTERM`) para despliegues sin cortar peticiones.
- Lee la IP real del visitante detrás de Cloudflare (`CF-Connecting-IP`) para los límites de solicitudes.

Varios servidores con balanceador **no** hacen falta a esta escala. Si algún día se necesitaran, habría que pasar la base de datos a PostgreSQL, las fotos a almacenamiento de objetos (R2/S3) y los límites a un almacén compartido (Redis).

## Railway

1. Crea una cuenta en https://railway.app (plan Hobby, ~US$ 5 al mes).
2. **New Project → Deploy from GitHub repo** → `Josephml23/Proyecto-01`.
3. En el servicio: **Settings → Volumes → Add Volume**, ruta de montaje `/data`.
4. **Variables**: copia las de `.env.example` (`NODE_ENV=production`, `DATA_DIR=/data`, `TRUST_PROXY=1`, y si quieres `SENTRY_DSN` y `ALERTA_NTFY_TOPIC`).
5. El archivo `railway.json` ya indica cómo compilar (`npm run build`), cómo arrancar y que revise `/salud`.
6. La primera vez, el servidor crea las contraseñas iniciales y las escribe en `/data/clave-inicial.txt`. Puedes verlas en los **logs** del despliegue, o fijarlas antes desde la consola de Railway con `npm run clave -- "..."`.

## Dominio opticaazul.pe con Cloudflare

1. Compra el dominio en https://punto.pe (o un registrador autorizado).
2. Crea una cuenta gratis en Cloudflare → **Add a site** → `opticaazul.pe` → plan Free.
3. En Punto.pe cambia los **servidores DNS** por los dos que te da Cloudflare.
4. En Railway → **Settings → Networking → Custom Domain** → `opticaazul.pe` (y `www.opticaazul.pe`). Railway te da un registro CNAME.
5. En Cloudflare → **DNS**: crea ese CNAME con la nube naranja **activada** (proxy).
6. Cloudflare → **SSL/TLS** → modo **Full (strict)**.
7. Cloudflare → **Caching → Configuration**: deja el nivel estándar. Los archivos de `/assets/*` y `/uploads/*` ya llegan con caché de 1 año.

## Control de versiones

- Repositorio: https://github.com/Josephml23/Proyecto-01
- Cada versión publicada se marca con una etiqueta (`git tag v1.1.0`) y se anota en `CHANGELOG.md`.
- Railway vuelve a desplegar solo cada vez que subes cambios a la rama `main`.
