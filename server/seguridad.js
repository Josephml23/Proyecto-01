// Seguridad: contraseñas, sesiones, encabezados, origen de las peticiones,
// límites de solicitudes (rate limiting) y validación de las fotos subidas.

const crypto = require('node:crypto');
const cfg = require('./config');
const { credenciales, sesiones } = require('./db');

// ---------- contraseñas ----------
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function hashClave(clave, saltHex) {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const hash = crypto.scryptSync(clave, salt, 64, SCRYPT);
  return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}

// Las claves migradas de la versión anterior usan los parámetros por defecto
function verificarClave(rol, clave) {
  const c = credenciales.obtener(rol);
  if (!c || typeof clave !== 'string' || clave.length > 200) return { ok: false, existe: Boolean(c) };
  const esperado = Buffer.from(c.hash, 'hex');
  for (const opciones of [SCRYPT, {}]) {
    const calc = crypto.scryptSync(clave, Buffer.from(c.salt, 'hex'), 64, opciones);
    if (calc.length === esperado.length && crypto.timingSafeEqual(calc, esperado)) {
      return { ok: true, existe: true, debeCambiar: Boolean(c.debe_cambiar) };
    }
  }
  return { ok: false, existe: true };
}

function validarNuevaClave(clave) {
  if (typeof clave !== 'string' || clave.length < 10) return 'La nueva contraseña debe tener al menos 10 caracteres.';
  if (clave.length > 128) return 'La nueva contraseña es demasiado larga.';
  if (!/[a-zA-Z]/.test(clave) || !/\d/.test(clave)) return 'Usa letras y números en la nueva contraseña.';
  return null;
}

function guardarClave(rol, clave, debeCambiar = false) {
  const { salt, hash } = hashClave(clave);
  credenciales.guardar(rol, salt, hash, debeCambiar);
}

// ---------- cookies y sesiones ----------
const COOKIE = { admin: 'oa_sesion', dev: 'oa_dev' };

function leerCookies(req) {
  const out = {};
  for (const parte of (req.headers.cookie || '').split(';')) {
    const i = parte.indexOf('=');
    if (i > 0) {
      try { out[parte.slice(0, i).trim()] = decodeURIComponent(parte.slice(i + 1).trim()); } catch {}
    }
  }
  return out;
}

function cookieSesion(rol, token, maxAge) {
  return [
    `${COOKIE[rol]}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAge}`,
    cfg.COOKIE_SECURE ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}

function abrirSesion(rol, req) {
  const token = crypto.randomBytes(32).toString('hex');
  const horas = cfg.SESION_HORAS[rol];
  sesiones.crear(token, rol, horas, ipAnonima(ipCliente(req)), req.headers['user-agent']);
  return { token, cookie: cookieSesion(rol, token, horas * 3600) };
}

function sesionDe(req, rol) {
  const token = leerCookies(req)[COOKIE[rol]];
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const s = sesiones.obtener(token);
  return s && s.rol === rol ? { ...s, token } : null;
}

function cerrarSesion(req, rol) {
  const token = leerCookies(req)[COOKIE[rol]];
  if (token) sesiones.borrar(token);
  return cookieSesion(rol, '', 0);
}

// ---------- IP del visitante ----------
function ipCliente(req) {
  if (cfg.TRUST_PROXY) {
    const cf = req.headers['cf-connecting-ip'];
    if (cf) return String(cf).trim();
    const xff = req.headers['x-forwarded-for'];
    if (xff) return String(xff).split(',')[0].trim();
  }
  return (req.socket.remoteAddress || '').replace(/^::ffff:/, '') || 'desconocida';
}

// Para los registros se guarda la IP sin su parte final (privacidad)
function ipAnonima(ip) {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return ip.replace(/\.\d+$/, '.0');
  if (ip.includes(':')) return ip.split(':').slice(0, 3).join(':') + '::';
  return ip;
}

// ---------- encabezados de seguridad ----------
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://res.cloudinary.com",
  "frame-src https://www.google.com https://maps.google.com",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  cfg.PROD ? 'upgrade-insecure-requests' : '',
].filter(Boolean).join('; ');

const ENCABEZADOS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': CSP,
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  ...(cfg.PROD ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
};

// ---------- origen de las peticiones (protección CSRF) ----------
// Toda acción que cambia datos debe venir desde esta misma web.
function origenValido(req) {
  const origen = req.headers.origin || req.headers.referer;
  if (!origen) return false;
  let host;
  try { host = new URL(origen).host; } catch { return false; }
  const propio = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  return host === propio;
}

// ---------- rate limiting (ventana fija por IP) ----------
const LIMITES = {
  paginas: { max: 300, ventana: 60 * 1000 },
  api: { max: 120, ventana: 60 * 1000 },
  escritura: { max: 30, ventana: 60 * 1000 },
  errores: { max: 20, ventana: 60 * 1000 },
};
const contadores = new Map(); // `${grupo}:${ip}` -> { n, reinicio, avisado }

function limitar(grupo, ip) {
  const regla = LIMITES[grupo];
  const clave = `${grupo}:${ip}`;
  const ahora = Date.now();
  let c = contadores.get(clave);
  if (!c || c.reinicio <= ahora) {
    c = { n: 0, reinicio: ahora + regla.ventana, avisado: false };
    contadores.set(clave, c);
  }
  c.n += 1;
  const excedido = c.n > regla.max;
  const primeraVez = excedido && !c.avisado;
  if (excedido) c.avisado = true;
  return { excedido, primeraVez, reintentar: Math.ceil((c.reinicio - ahora) / 1000) };
}

// Intentos de acceso fallidos: 5 por IP y rol bloquean 15 minutos
const fallidos = new Map();
const login = {
  bloqueado(ip, rol) {
    const f = fallidos.get(`${rol}:${ip}`);
    return f && f.hasta > Date.now() ? Math.ceil((f.hasta - Date.now()) / 60000) : 0;
  },
  fallo(ip, rol) {
    const clave = `${rol}:${ip}`;
    const f = fallidos.get(clave);
    const n = (f && f.hasta && f.hasta <= Date.now() ? 0 : f?.n || 0) + 1;
    const bloquea = n >= 5;
    fallidos.set(clave, { n, hasta: bloquea ? Date.now() + 15 * 60 * 1000 : 0 });
    return bloquea;
  },
  exito(ip, rol) {
    fallidos.delete(`${rol}:${ip}`);
  },
};

setInterval(() => {
  const ahora = Date.now();
  for (const [k, c] of contadores) if (c.reinicio <= ahora) contadores.delete(k);
  for (const [k, f] of fallidos) if (!f.hasta || f.hasta <= ahora) fallidos.delete(k);
  sesiones.limpiar();
}, 5 * 60 * 1000).unref();

// ---------- fotos: el contenido debe ser realmente una imagen ----------
const FIRMAS = [
  { tipo: 'image/jpeg', ext: '.jpg', ok: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { tipo: 'image/png', ext: '.png', ok: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { tipo: 'image/webp', ext: '.webp', ok: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
];

function validarImagen(dataUrl) {
  const m = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return { error: 'Formato de foto no válido (usa JPG, PNG o WebP)' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > cfg.MAX_IMAGEN) return { error: 'Una foto supera los 5 MB' };
  const firma = FIRMAS.find((f) => f.ok(buf));
  if (!firma) return { error: 'El archivo no es una imagen válida' };
  return { buf, ext: firma.ext };
}

module.exports = {
  hashClave, verificarClave, validarNuevaClave, guardarClave,
  abrirSesion, sesionDe, cerrarSesion, leerCookies,
  ipCliente, ipAnonima, ENCABEZADOS, origenValido,
  limitar, login, validarImagen,
};
