const crypto = require('node:crypto');
const { ejecutar, uno } = require('./turso');

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SESION_HORAS = { admin: 8, dev: 4 };
const COOKIE = { admin: 'oa_sesion', dev: 'oa_dev' };

function hashClave(clave, saltHex) {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const hash = crypto.scryptSync(clave, salt, 64, SCRYPT);
  return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}

async function verificarClave(rol, clave) {
  const c = await uno('SELECT * FROM credenciales WHERE rol = ?', [rol]);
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

async function guardarClave(rol, clave, debeCambiar = false) {
  const { salt, hash } = hashClave(clave);
  await ejecutar(
    `INSERT INTO credenciales (rol, salt, hash, debe_cambiar, actualizado) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(rol) DO UPDATE SET salt = excluded.salt, hash = excluded.hash, debe_cambiar = excluded.debe_cambiar, actualizado = excluded.actualizado`,
    [rol, salt, hash, debeCambiar ? 1 : 0, new Date().toISOString()]
  );
}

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

function hashToken(t) {
  return crypto.createHash('sha256').update(String(t)).digest('hex');
}

function cookieSesion(rol, token, maxAge) {
  return [
    `${COOKIE[rol]}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
    'Secure',
  ].join('; ');
}

async function abrirSesion(rol, req) {
  const token = crypto.randomBytes(32).toString('hex');
  const horas = SESION_HORAS[rol];
  const ahora = Date.now();
  await ejecutar(
    'INSERT INTO sesiones (token_hash, rol, creada, expira, ip, agente) VALUES (?, ?, ?, ?, ?, ?)',
    [hashToken(token), rol, ahora, ahora + horas * 3600 * 1000, ipAnonima(ipCliente(req)), String(req.headers['user-agent'] || '').slice(0, 200)]
  );
  return { token, cookie: cookieSesion(rol, token, horas * 3600) };
}

async function sesionDe(req, rol) {
  const token = leerCookies(req)[COOKIE[rol]];
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const s = await uno('SELECT * FROM sesiones WHERE token_hash = ? AND expira > ?', [hashToken(token), Date.now()]);
  return s && s.rol === rol ? { ...s, token } : null;
}

async function cerrarSesion(req, rol) {
  const token = leerCookies(req)[COOKIE[rol]];
  if (token) await ejecutar('DELETE FROM sesiones WHERE token_hash = ?', [hashToken(token)]);
  return cookieSesion(rol, '', 0);
}

async function cerrarOtras(rol, token) {
  await ejecutar('DELETE FROM sesiones WHERE rol = ? AND token_hash <> ?', [rol, hashToken(token)]);
}

function ipCliente(req) {
  const cf = req.headers['cf-connecting-ip'];
  if (cf) return String(cf).trim();
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return (req.socket?.remoteAddress || '').replace(/^::ffff:/, '') || 'desconocida';
}

function ipAnonima(ip) {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return ip.replace(/\.\d+$/, '.0');
  if (ip.includes(':')) return ip.split(':').slice(0, 3).join(':') + '::';
  return ip;
}

function origenValido(req) {
  const origen = req.headers.origin || req.headers.referer;
  if (!origen) return false;
  let host;
  try { host = new URL(origen).host; } catch { return false; }
  const propio = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  return host === propio;
}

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
  'upgrade-insecure-requests',
].join('; ');

module.exports = {
  verificarClave, validarNuevaClave, guardarClave,
  abrirSesion, sesionDe, cerrarSesion, cerrarOtras,
  ipCliente, ipAnonima, origenValido, leerCookies,
  COOKIE, CSP,
};
