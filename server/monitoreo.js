// Monitoreo: registro de todo lo que pasa (solicitudes, errores, accesos,
// acciones del panel), envío de errores a Sentry y alertas gratis por ntfy.

const crypto = require('node:crypto');
const os = require('node:os');
const cfg = require('./config');
const { db } = require('./db');

const insertar = db.prepare(`INSERT INTO eventos (ts, tipo, nivel, mensaje, metodo, ruta, estado, ms, ip, rol, detalle)
  VALUES (:ts, :tipo, :nivel, :mensaje, :metodo, :ruta, :estado, :ms, :ip, :rol, :detalle)`);

const INICIO = Date.now();

// tipo: solicitud | error | cliente | acceso | admin | limite | sistema
function registrar(ev) {
  const fila = {
    ts: Date.now(),
    tipo: ev.tipo,
    nivel: ev.nivel || 'info',
    mensaje: ev.mensaje ? String(ev.mensaje).slice(0, 500) : null,
    metodo: ev.metodo || null,
    ruta: ev.ruta ? String(ev.ruta).slice(0, 300) : null,
    estado: ev.estado ?? null,
    ms: ev.ms ?? null,
    ip: ev.ip || null,
    rol: ev.rol || null,
    detalle: ev.detalle ? JSON.stringify(ev.detalle).slice(0, 8000) : null,
  };
  try {
    insertar.run(fila);
  } catch (err) {
    console.error('No se pudo registrar el evento', err.message);
  }
  if (fila.nivel === 'error' || fila.nivel === 'aviso' || !cfg.PROD) {
    const linea = { ts: new Date(fila.ts).toISOString(), ...fila, detalle: ev.detalle };
    (fila.nivel === 'error' ? console.error : console.log)(JSON.stringify(linea));
  }
}

// ---------- Sentry (sin SDK: API de "envelopes") ----------
let sentry = null;
if (cfg.SENTRY_DSN) {
  try {
    const u = new URL(cfg.SENTRY_DSN);
    const proyecto = u.pathname.replace(/^\/+/, '');
    sentry = {
      url: `${u.protocol}//${u.host}/api/${proyecto}/envelope/`,
      clave: u.username,
    };
  } catch {
    console.error('SENTRY_DSN no es válido; Sentry queda desactivado');
  }
}

function aSentry({ mensaje, tipo = 'Error', pila, plataforma = 'node', nivel = 'error', etiquetas = {}, extra = {}, url }) {
  if (!sentry) return;
  const id = crypto.randomUUID().replace(/-/g, '');
  const evento = {
    event_id: id,
    timestamp: Date.now() / 1000,
    platform: plataforma === 'javascript' ? 'javascript' : 'node',
    level: nivel,
    environment: cfg.ENTORNO,
    release: `optica-azul@${cfg.VERSION.version}+${cfg.VERSION.commit}`,
    server_name: os.hostname(),
    tags: { origen: plataforma === 'javascript' ? 'navegador' : 'servidor', ...etiquetas },
    exception: { values: [{ type: tipo, value: String(mensaje).slice(0, 1000), ...(pila ? { stacktrace: { frames: framesDe(pila) } } : {}) }] },
    extra: { ...extra, pila: pila ? String(pila).slice(0, 4000) : undefined },
    ...(url ? { request: { url } } : {}),
  };
  const sobre = [
    JSON.stringify({ event_id: id, sent_at: new Date().toISOString(), dsn: cfg.SENTRY_DSN }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(evento),
  ].join('\n');
  fetch(sentry.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${sentry.clave}, sentry_client=optica-azul/1.0`,
    },
    body: sobre,
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});
}

// Convierte una pila de JS en los "frames" que Sentry entiende (de abajo hacia arriba)
function framesDe(pila) {
  return String(pila).split('\n').slice(1, 30).map((l) => {
    const m = /at (?:(.*?) \()?(.*?):(\d+):(\d+)\)?$/.exec(l.trim());
    return m ? { function: m[1] || '?', filename: m[2], lineno: Number(m[3]), colno: Number(m[4]) } : { function: l.trim() };
  }).reverse();
}

// ---------- alertas gratis por ntfy (notificación al celular) ----------
const ultimasAlertas = new Map();

function alertar(titulo, mensaje, { prioridad = 'high', clave = titulo, cadaMinutos = 10 } = {}) {
  const ahora = Date.now();
  const previa = ultimasAlertas.get(clave);
  if (previa && ahora - previa < cadaMinutos * 60 * 1000) return false;
  ultimasAlertas.set(clave, ahora);
  registrar({ tipo: 'sistema', nivel: 'aviso', mensaje: `Alerta: ${titulo}`, detalle: { mensaje, enviada: Boolean(cfg.NTFY_TOPIC) } });
  if (!cfg.NTFY_TOPIC) return false;
  // Publicación en JSON: admite tildes en el título sin codificar encabezados
  fetch(cfg.NTFY_SERVER, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic: cfg.NTFY_TOPIC,
      title: `Óptica Azul: ${titulo}`,
      message: String(mensaje).slice(0, 1000),
      priority: { min: 1, low: 2, default: 3, high: 4, max: 5 }[prioridad] || 4,
      tags: ['eyeglasses', 'warning'],
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});
  return true;
}

// ---------- errores ----------
function errorServidor(err, contexto = {}) {
  registrar({
    tipo: 'error', nivel: 'error', mensaje: err.message, metodo: contexto.metodo, ruta: contexto.ruta,
    estado: 500, ip: contexto.ip, detalle: { pila: String(err.stack || '').slice(0, 4000) },
  });
  aSentry({ mensaje: err.message, tipo: err.name || 'Error', pila: err.stack, url: contexto.ruta, etiquetas: { ruta: contexto.ruta || '' } });
  alertar('Error en el servidor', `${err.message}\nRuta: ${contexto.metodo || ''} ${contexto.ruta || ''}`, { clave: `srv:${err.message}` });
}

function errorCliente(d, ip) {
  registrar({
    tipo: 'cliente', nivel: 'error', mensaje: d.mensaje, ruta: d.url, ip,
    detalle: { fuente: d.fuente, linea: d.linea, columna: d.columna, pila: d.pila, agente: d.agente },
  });
  aSentry({ mensaje: d.mensaje, pila: d.pila, plataforma: 'javascript', url: d.url, extra: { fuente: d.fuente, linea: d.linea, agente: d.agente } });
  // Avisar si se juntan muchos errores del navegador en poco tiempo
  const recientes = db.prepare("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'cliente' AND ts > ?").get(Date.now() - 10 * 60 * 1000).n;
  if (recientes >= 10) alertar('Muchos errores en los navegadores', `${recientes} errores en 10 minutos. Último: ${d.mensaje}`, { clave: 'cliente:rafaga' });
}

// ---------- limpieza (retención de 30 días) ----------
function limpiar() {
  db.prepare('DELETE FROM eventos WHERE ts < ?').run(Date.now() - cfg.RETENCION_DIAS * 86400000);
  const n = db.prepare('SELECT COUNT(*) AS n FROM eventos').get().n;
  if (n > cfg.MAX_EVENTOS) {
    db.prepare('DELETE FROM eventos WHERE id IN (SELECT id FROM eventos ORDER BY id LIMIT ?)').run(n - cfg.MAX_EVENTOS);
  }
}
setInterval(limpiar, 6 * 3600 * 1000).unref();

// ---------- resúmenes para el panel del programador ----------
const contadorEstaticos = { n: 0 };

function resumen(desde) {
  const base = db.prepare(`SELECT
      SUM(tipo = 'solicitud') AS solicitudes,
      SUM(tipo = 'solicitud' AND estado >= 500) AS e5xx,
      SUM(tipo = 'solicitud' AND estado >= 400 AND estado < 500) AS e4xx,
      SUM(tipo = 'error') AS errores_servidor,
      SUM(tipo = 'cliente') AS errores_navegador,
      SUM(tipo = 'limite') AS bloqueos,
      SUM(tipo = 'acceso' AND nivel <> 'info') AS accesos_fallidos,
      SUM(tipo = 'admin') AS acciones_panel
    FROM eventos WHERE ts >= ?`).get(desde);
  const tiempos = db.prepare("SELECT ms FROM eventos WHERE tipo = 'solicitud' AND ts >= ? AND ms IS NOT NULL ORDER BY ms").all(desde).map((r) => r.ms);
  const pct = (p) => (tiempos.length ? Math.round(tiempos[Math.min(tiempos.length - 1, Math.floor(tiempos.length * p))] * 10) / 10 : 0);
  return { ...base, p50: pct(0.5), p95: pct(0.95) };
}

function seriePorHora(desde) {
  return db.prepare(`SELECT (ts / 3600000) * 3600000 AS hora,
      SUM(tipo = 'solicitud') AS solicitudes,
      SUM(nivel = 'error') AS errores
    FROM eventos WHERE ts >= ? GROUP BY hora ORDER BY hora`).all(desde);
}

function erroresAgrupados(desde) {
  return db.prepare(`SELECT tipo, mensaje, COUNT(*) AS veces, MAX(ts) AS ultimo, MAX(ruta) AS ruta
    FROM eventos WHERE nivel = 'error' AND tipo <> 'solicitud' AND ts >= ? GROUP BY tipo, mensaje ORDER BY ultimo DESC LIMIT 50`).all(desde);
}

function listarEventos({ tipo, nivel, q, antes, limite = 100 }) {
  const condiciones = [];
  const params = [];
  if (tipo) { condiciones.push('tipo = ?'); params.push(tipo); }
  if (nivel) { condiciones.push('nivel = ?'); params.push(nivel); }
  if (q) { condiciones.push('(mensaje LIKE ? OR ruta LIKE ? OR detalle LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (antes) { condiciones.push('id < ?'); params.push(Number(antes)); }
  const where = condiciones.length ? 'WHERE ' + condiciones.join(' AND ') : '';
  params.push(Math.min(200, Math.max(1, Number(limite) || 100)));
  return db.prepare(`SELECT * FROM eventos ${where} ORDER BY id DESC LIMIT ?`).all(...params).map((e) => ({
    ...e, detalle: e.detalle ? JSON.parse(e.detalle) : null,
  }));
}

module.exports = {
  INICIO, registrar, aSentry, alertar, errorServidor, errorCliente, limpiar,
  resumen, seriePorHora, erroresAgrupados, listarEventos, contadorEstaticos,
  sentryActivo: () => Boolean(sentry),
  ntfyActivo: () => Boolean(cfg.NTFY_TOPIC),
};
