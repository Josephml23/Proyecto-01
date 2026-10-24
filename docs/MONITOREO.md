# Monitoreo de Óptica Azul

Hay cuatro capas. La primera ya funciona sola; las otras tres se activan con cuentas gratuitas.

| Capa | Qué hace | Costo | Estado |
| --- | --- | --- | --- |
| Registro interno + panel del programador | Guarda 30 días de solicitudes, errores del servidor y del navegador, accesos, bloqueos y acciones del panel. Se ve en `/programador`. | Gratis | Activo |
| Sentry | Panel con el detalle de cada error (servidor y navegador), agrupado y con aviso por correo. | Gratis (plan Developer) | Se activa con `SENTRY_DSN` |
| Alertas al celular (ntfy) | Notificación al teléfono cuando hay errores, ataques, accesos bloqueados o reinicios. | Gratis, sin cuenta | Se activa con `ALERTA_NTFY_TOPIC` |
| UptimeRobot | Revisa `/salud` cada 5 minutos y avisa si la página se cae (lo único que el propio servidor no puede avisar). | Gratis | Se configura en su web |

## 1. Sentry

1. Crea una cuenta gratis en https://sentry.io (plan **Developer**).
2. Crea un proyecto de tipo **Node.js** con el nombre `optica-azul`.
3. Ve a **Settings → Projects → optica-azul → Client Keys (DSN)** y copia el DSN (empieza con `https://...@...ingest.sentry.io/...`).
4. En el hosting (Railway → tu servicio → **Variables**) agrega `SENTRY_DSN` con ese valor y vuelve a desplegar.
5. En `/programador` → **Monitoreo y alertas**, Sentry debe decir **Activo**. Pulsa **Generar error de prueba** y revisa que aparezca en Sentry → **Issues**.

El DSN solo vive en el servidor: los errores del navegador pasan por `/api/errores` y el servidor los reenvía, así el DSN no queda en el front end. En Sentry → **Alerts** puedes activar el aviso por correo de cada error nuevo.

## 2. Alertas gratis al celular (ntfy)

1. Instala la app **ntfy** (Android / iPhone).
2. Inventa un nombre de tema largo y difícil de adivinar, por ejemplo `optica-azul-alertas-7f3k9q2`. Cualquiera que sepa el nombre puede leerlo, así que no uses uno obvio.
3. En la app: **Suscribirse a un tema** → escribe ese nombre.
4. En el hosting agrega la variable `ALERTA_NTFY_TOPIC` con ese nombre y vuelve a desplegar.
5. En `/programador` pulsa **Enviar alerta de prueba**: te debe llegar al celular.

Te avisa de: errores del servidor, 10+ errores de navegador en 10 minutos, posibles ataques (20+ bloqueos por exceso de solicitudes en 5 minutos), 5 contraseñas incorrectas seguidas en un panel y cada reinicio del servidor. La misma alerta no se repite más de una vez cada 10 minutos.

## 3. Monitor de caídas (UptimeRobot)

1. Crea una cuenta gratis en https://uptimerobot.com.
2. **Add New Monitor** → tipo **HTTP(s)**.
3. URL: `https://opticaazul.pe/salud` · intervalo: **5 minutos**.
4. En **Alert Contacts** agrega tu correo (y, si quieres, la app de UptimeRobot para avisos al celular).

`/salud` responde `{"ok": true}` cuando el servidor, la base de datos y el disco de fotos están bien, y un error 503 si algo falla.

## 4. Panel del programador

En `/programador` (contraseña propia, distinta de la de gerencia):

- **Estado del sitio**: si hubo errores del servidor en la última hora, memoria, tamaño de la base de datos, fotos, modelos y sesiones abiertas.
- **Métricas**: solicitudes, errores 5xx y 4xx, errores del navegador, bloqueos, accesos fallidos, acciones del panel y tiempos de respuesta (p50 y p95), por última hora o 24 h, con gráfico por hora.
- **Fallas de los últimos 7 días**: agrupadas por mensaje, con cuántas veces pasó y cuándo fue la última.
- **Registro de actividad**: todo lo que pasó, con filtros por tipo y nivel y búsqueda. Clic en una fila para ver el detalle completo.
- Botones para probar las alertas y Sentry.

Se actualiza solo cada 15 segundos. Los registros se borran a los 30 días y las IP se guardan recortadas (sin su último número) por privacidad.
