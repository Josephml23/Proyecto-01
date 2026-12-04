// Respuestas HTTP con caché y compresión: archivos estáticos (versión
// compilada con nombres únicos), fotos subidas y JSON comprimido.

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const cfg = require('./config');
const { ENCABEZADOS } = require('./seguridad');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const TEXTO = new Set(['.html', '.css', '.js', '.json', '.txt', '.xml', '.svg']);

// Páginas con su propia ruta
const PAGINAS = {
  '/': '/index.html',
  '/admin': '/admin.html',
  '/programador': '/programador.html',
  '/privacidad': '/privacidad.html',
  '/cookies': '/cookies.html',
  '/instalar': '/instalar.html',
};
const PRIVADAS = new Set(['/admin.html', '/programador.html', '/instalar.html']);

function codificacion(req) {
  const ae = String(req.headers['accept-encoding'] || '');
  if (/\bbr\b/.test(ae)) return 'br';
  if (/\bgzip\b/.test(ae)) return 'gzip';
  return null;
}

// ---------- JSON comprimido, con ETag opcional ----------
function enviar(res, req, estado, cuerpo, extra = {}) {
  const esJson = typeof cuerpo !== 'string' && !Buffer.isBuffer(cuerpo);
  let datos = Buffer.isBuffer(cuerpo) ? cuerpo : Buffer.from(esJson ? JSON.stringify(cuerpo) : String(cuerpo));
  const cabeceras = {
    ...ENCABEZADOS,
    'Content-Type': esJson ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Accept-Encoding',
    ...extra,
  };
  const cod = req && datos.length > 1024 ? codificacion(req) : null;
  if (cod === 'br') datos = zlib.brotliCompressSync(datos, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
  else if (cod === 'gzip') datos = zlib.gzipSync(datos, { level: 6 });
  if (cod) cabeceras['Content-Encoding'] = cod;
  cabeceras['Content-Length'] = datos.length;
  res.writeHead(estado, cabeceras);
  res.end(req && req.method === 'HEAD' ? undefined : datos);
}

// Respuesta en caché (por ejemplo, el catálogo público) con 304 si no cambió
function crearCache() {
  let entrada = null;
  return {
    obtener(generar) {
      if (!entrada) {
        const json = Buffer.from(JSON.stringify(generar()));
        entrada = {
          json,
          br: zlib.brotliCompressSync(json),
          gzip: zlib.gzipSync(json),
          etag: '"' + crypto.createHash('sha1').update(json).digest('base64url').slice(0, 20) + '"',
        };
      }
      return entrada;
    },
    invalidar() { entrada = null; },
  };
}

function enviarCache(res, req, entrada, cacheControl) {
  const cabeceras = {
    ...ENCABEZADOS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    ETag: entrada.etag,
    Vary: 'Accept-Encoding',
  };
  if (req.headers['if-none-match'] === entrada.etag) {
    res.writeHead(304, cabeceras);
    return res.end();
  }
  const cod = codificacion(req);
  const datos = cod ? entrada[cod] : entrada.json;
  if (cod) cabeceras['Content-Encoding'] = cod;
  cabeceras['Content-Length'] = datos.length;
  res.writeHead(200, cabeceras);
  res.end(req.method === 'HEAD' ? undefined : datos);
}

// ---------- archivos ----------
async function servirArchivo(req, res, base, rel, cacheControl, extra = {}, estado = 200) {
  const archivo = path.normalize(path.join(base, rel));
  if (!archivo.startsWith(base + path.sep)) return false;
  let stat;
  try {
    stat = await fsp.stat(archivo);
    if (!stat.isFile()) return false;
  } catch {
    return false;
  }
  const ext = path.extname(archivo).toLowerCase();
  const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const cabeceras = {
    ...ENCABEZADOS,
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': cacheControl,
    ETag: etag,
    ...extra,
  };
  if (estado === 200 && req.headers['if-none-match'] === etag) {
    res.writeHead(304, cabeceras);
    res.end();
    return true;
  }
  let ruta = archivo;
  let tamano = stat.size;
  if (TEXTO.has(ext)) {
    cabeceras.Vary = 'Accept-Encoding';
    // La versión compilada trae copias ya comprimidas (.br / .gz)
    const cod = codificacion(req);
    const sufijo = cod === 'br' ? '.br' : cod === 'gzip' ? '.gz' : null;
    if (sufijo) {
      try {
        const s = await fsp.stat(archivo + sufijo);
        ruta = archivo + sufijo;
        tamano = s.size;
        cabeceras['Content-Encoding'] = cod;
      } catch {}
    }
  }
  cabeceras['Content-Length'] = tamano;
  res.writeHead(estado, cabeceras);
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(ruta).pipe(res);
  return true;
}

async function servirEstatico(req, res, pathname, estado = 200) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return false; }
  rel = PAGINAS[rel.replace(/\/+$/, '') || '/'] || rel;
  const ext = path.extname(rel).toLowerCase();

  // Fotos subidas: nombre único, nunca cambian
  if (rel.startsWith('/uploads/')) {
    return servirArchivo(req, res, cfg.UPLOADS, rel.slice('/uploads'.length), 'public, max-age=31536000, immutable');
  }
  if (rel.startsWith('/data/') && ext !== '.txt') return false;

  let cache = 'public, max-age=3600';
  if (ext === '.html') cache = 'no-cache';
  // En la versión compilada, JS, CSS e imágenes llevan un código en el nombre
  else if (cfg.WEB_DIR.endsWith('dist') && /\.[a-f0-9]{10}\.[a-z0-9]+$/.test(rel)) cache = 'public, max-age=31536000, immutable';
  else if (!cfg.WEB_DIR.endsWith('dist')) cache = 'no-cache';

  const extra = PRIVADAS.has(rel) ? { 'X-Robots-Tag': 'noindex, nofollow' } : {};
  return servirArchivo(req, res, cfg.WEB_DIR, rel, estado === 200 ? cache : 'no-store', extra, estado);
}

module.exports = { enviar, crearCache, enviarCache, servirEstatico, MIME };
