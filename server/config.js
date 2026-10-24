// Configuración del servidor. Todo lo sensible o propio del entorno
// llega por variables de entorno (ver .env.example).

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const DIST = path.join(ROOT, 'dist');

function leerVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(DIST, 'version.json'), 'utf8'));
  } catch {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    return { version: pkg.version, commit: 'local', fecha: null };
  }
}

module.exports = {
  ROOT,
  PROD,
  PORT: Number(process.env.PORT) || 3000,
  DATA_DIR,
  DB_FILE: path.join(DATA_DIR, 'optica.db'),
  UPLOADS: path.join(DATA_DIR, 'uploads'),
  SEED_DIR: path.join(ROOT, 'seed'),
  // Se sirve la versión compilada (dist) si existe; si no, las fuentes (public)
  WEB_DIR: fs.existsSync(path.join(DIST, 'index.html')) ? DIST : path.join(ROOT, 'public'),
  COOKIE_SECURE: process.env.COOKIE_SECURE === '1' || PROD,
  // Detrás de Cloudflare o del proxy del hosting, la IP real llega en un encabezado
  TRUST_PROXY: process.env.TRUST_PROXY === '1' || PROD,
  SENTRY_DSN: process.env.SENTRY_DSN || '',
  NTFY_TOPIC: process.env.ALERTA_NTFY_TOPIC || '',
  NTFY_SERVER: process.env.ALERTA_NTFY_SERVER || 'https://ntfy.sh',
  ENTORNO: process.env.NODE_ENV || 'development',
  VERSION: leerVersion(),

  SESION_HORAS: { admin: 8, dev: 4 },
  MAX_BODY: 40 * 1024 * 1024,
  MAX_FOTOS: 8,
  MAX_IMAGEN: 5 * 1024 * 1024,
  RETENCION_DIAS: 30,
  MAX_EVENTOS: 200000,

  CATEGORIAS: ['oftalmica', 'sol', 'deportiva', 'lectura'],
  PUBLICOS: ['unisex', 'mujer', 'hombre', 'infantil'],
};
