# Cambios

## v1.2.0 — 2026-10-26

- Lanzador con ventana para usar la computadora como servidor: enciende la página y el túnel, muestra y copia la dirección pública, reinicia lo que se caiga y evita la suspensión.
- Instalador para otra computadora (Node.js, dependencias, compilación, cloudflared, acceso directo y encendido automático opcional).
- Respaldo y restauración de datos, y paquete ZIP para llevar todo a otra PC.

## v1.1.0 — 2026-10-24

- Base de datos SQLite (incluida en Node) en lugar del archivo JSON, con vista pública de solo lectura y migración automática de los datos anteriores.
- Seguridad: protección CSRF por origen, validación del contenido real de las fotos, HSTS y cookie `Secure` en producción, `Permissions-Policy`, CSP más estricta, sesiones guardadas cifradas con vencimiento y cambio obligatorio de la contraseña inicial.
- Límites de solicitudes por IP (páginas, API, escrituras y reportes de errores) además del bloqueo por contraseñas incorrectas.
- Caché: front end compilado con nombres únicos y caché de 1 año, copias brotli/gzip, catálogo en memoria con ETag y respuestas 304.
- Build minificado sin source maps (`npm run build`), automático al arrancar y en modo desarrollo.
- Monitoreo: registro de 30 días, errores del navegador, Sentry, alertas al celular con ntfy y ruta `/salud`.
- Panel del programador en `/programador` con estado, métricas, fallas y registro de actividad.
- Política de privacidad, política de cookies y aviso de cookies (el mapa de Google solo se carga si se acepta).
- Página 404 y `robots.txt`.

## v1.0.0 — 2026-10-17

- Sitio público con intro del lente, catálogo con ficha de producto, lunas que trabajamos, contacto y mapa.
- Panel de gerencia para cargar, editar, ocultar y eliminar modelos con varias fotos.
