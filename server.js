// Óptica Azul — servidor sin dependencias de ejecución (Node 22+).
// Sitio público, panel de gerencia (/admin), panel del programador
// (/programador), base de datos SQLite, caché, límites y monitoreo.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const cfg = require('./server/config');
const db = require('./server/db');
const seg = require('./server/seguridad');
const mon = require('./server/monitoreo');
const { enviar, servirEstatico } = require('./server/web');
const { api, catalogo } = require('./server/rutas');

// ---------- enlace para compartir un modelo por WhatsApp ----------
function escapeHtml(v) {
  return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function origenPublico(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost');
  if (!/^[a-z0-9.:-]+$/i.test(host)) return 'http://localhost:' + cfg.PORT;
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto = String(req.headers['x-forwarded-proto'] || (local ? 'http' : 'https')).split(',')[0].trim();
  return `${proto === 'http' ? 'http' : 'https'}://${host}`;
}

function servirModelo(req, res, id) {
  const p = db.productos.obtener('publico', id);
  if (!p) {
    res.writeHead(302, { ...seg.ENCABEZADOS, Location: '/#catalogo' });
    return res.end();
  }
  const origen = origenPublico(req);
  const destino = `/#modelo/${encodeURIComponent(p.id)}`;
  const titulo = `${p.nombre} · ${p.marca} | Óptica Azul`;
  const desc = p.descripcion || 'Modelo en exhibición en Óptica Azul. Consulta disponibilidad por WhatsApp.';
  const img = origen + p.imagenes[0];
  const tipo = /\.png$/i.test(img) ? 'image/png' : /\.webp$/i.test(img) ? 'image/webp' : 'image/jpeg';
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(titulo)}</title><meta name="description" content="${escapeHtml(desc)}"><meta property="og:type" content="product"><meta property="og:site_name" content="Óptica Azul"><meta property="og:title" content="${escapeHtml(titulo)}"><meta property="og:description" content="${escapeHtml(desc)}"><meta property="og:url" content="${escapeHtml(origen + '/modelo/' + p.id)}"><meta property="og:image" content="${escapeHtml(img)}"><meta property="og:image:secure_url" content="${escapeHtml(img)}"><meta property="og:image:type" content="${tipo}"><meta property="og:image:alt" content="${escapeHtml(p.nombre + ' de ' + p.marca)}"><meta name="twitter:card" content="summary_large_image"><meta http-equiv="refresh" content="0; url=${escapeHtml(destino)}"><link rel="canonical" href="${escapeHtml(origen + '/modelo/' + p.id)}"></head><body><p><a href="${escapeHtml(destino)}">Ver ${escapeHtml(p.nombre)} en Óptica Azul</a></p></body></html>`;
  enviar(res, req, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
}

// ---------- salud (para el monitor de disponibilidad) ----------
function salud(req, res) {
  let ok = true;
  try { db.db.prepare('SELECT 1').get(); } catch { ok = false; }
  try { fs.accessSync(cfg.UPLOADS, fs.constants.W_OK); } catch { ok = false; }
  enviar(res, req, ok ? 200 : 503, {
    ok,
    version: cfg.VERSION.version,
    activoSegundos: Math.round((Date.now() - mon.INICIO) / 1000),
  });
}

// ---------- instalación remota ----------
const PAQUETE_ZIP = path.join(cfg.ROOT, 'entrega', 'OpticaAzul-para-otra-PC.zip');
let construyendo = null;

function construirPaquete() {
  if (construyendo) return construyendo;
  construyendo = new Promise((resolve, reject) => {
    execFile(process.execPath, [
      '--disable-warning=ExperimentalWarning',
      path.join(cfg.ROOT, 'scripts', 'empaquetar.js'),
    ], { cwd: cfg.ROOT, timeout: 180000 }, (err) => {
      construyendo = null;
      if (err) reject(err); else resolve();
    });
  });
  return construyendo;
}

function scriptInstalador(origen) {
  return [
    '# Instalador remoto de Óptica Azul',
    '# Descarga el paquete, lo extrae y ejecuta el instalador.',
    '$ErrorActionPreference = "Stop"',
    '',
    '$origen = "' + origen.replace(/"/g, '`"') + '"',
    '$carpeta = "C:\\OpticaAzul"',
    '$zip = Join-Path $env:TEMP "OpticaAzul-instalador.zip"',
    '',
    'Write-Host ""',
    'Write-Host "=== Instalador de Óptica Azul ===" -ForegroundColor Cyan',
    'Write-Host "Se instalará en: $carpeta"',
    'Write-Host ""',
    '',
    '# 1. Descargar',
    'Write-Host "Descargando el paquete desde $origen …" -ForegroundColor Yellow',
    '[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12',
    'Invoke-WebRequest -UseBasicParsing -Uri "$origen/api/paquete" -OutFile $zip',
    '$mb = [math]::Round((Get-Item $zip).Length / 1MB, 1)',
    'Write-Host "Descargado: $mb MB" -ForegroundColor Green',
    '',
    '# 2. Extraer',
    'Write-Host "Extrayendo en $carpeta …" -ForegroundColor Yellow',
    'if (Test-Path $carpeta) {',
    '  $r = Read-Host "Ya existe $carpeta. ¿Reemplazar? (S/N)"',
    '  if ($r -notmatch "^[sS]") { Write-Host "Cancelado."; Remove-Item $zip -Force; Read-Host "Enter para cerrar"; exit }',
    '  Remove-Item $carpeta -Recurse -Force',
    '}',
    'Expand-Archive -Path $zip -DestinationPath $env:TEMP\\OpticaAzul-tmp -Force',
    '$extraido = Get-ChildItem $env:TEMP\\OpticaAzul-tmp | Select-Object -First 1',
    'Move-Item $extraido.FullName $carpeta',
    'Remove-Item $env:TEMP\\OpticaAzul-tmp -Recurse -Force -ErrorAction SilentlyContinue',
    'Remove-Item $zip -Force',
    'Write-Host "Extraído." -ForegroundColor Green',
    '',
    '# 3. Instalar',
    'Write-Host ""',
    'Write-Host "Ejecutando el instalador…" -ForegroundColor Yellow',
    'Write-Host ""',
    'Set-Location $carpeta',
    '& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$carpeta\\lanzador\\instalar.ps1"',
    '',
  ].join('\r\n');
}

function servirPaquete(req, res) {
  const servir = () => {
    try {
      const stat = fs.statSync(PAQUETE_ZIP);
      res.writeHead(200, {
        ...seg.ENCABEZADOS,
        'Content-Type': 'application/zip',
        'Content-Length': stat.size,
        'Content-Disposition': 'attachment; filename="OpticaAzul-para-otra-PC.zip"',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(PAQUETE_ZIP).pipe(res);
    } catch (err) {
      enviar(res, req, 500, { error: 'No se pudo preparar el paquete.' });
    }
  };

  if (fs.existsSync(PAQUETE_ZIP)) return servir();
  construirPaquete().then(servir).catch(() => {
    enviar(res, req, 500, { error: 'Error al construir el paquete. Ejecuta «npm run empaquetar» en el servidor.' });
  });
}

// ---------- servidor ----------
const ESTATICO = /\.(?:css|js|png|jpe?g|webp|svg|ico|woff2|txt|br|gz)$/i;

const server = http.createServer(async (req, res) => {
  const inicio = process.hrtime.bigint();
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    res.writeHead(400);
    return res.end();
  }
  const ip = seg.ipCliente(req);
  const esApi = url.pathname.startsWith('/api/');
  const esEstatico = !esApi && ESTATICO.test(url.pathname);
  let rolLog = null;

  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
    // Archivos estáticos que salen bien solo se cuentan; lo demás queda registrado
    if (esEstatico && res.statusCode < 400) {
      mon.contadorEstaticos.n += 1;
      return;
    }
    if (url.pathname.startsWith('/api/dev/') && req.method === 'GET' && res.statusCode < 400) return;
    mon.registrar({
      tipo: 'solicitud',
      nivel: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'aviso' : 'info',
      metodo: req.method,
      ruta: url.pathname + (url.search && !esApi ? url.search : ''),
      estado: res.statusCode,
      ms: Math.round(ms * 10) / 10,
      ip: seg.ipAnonima(ip),
      rol: rolLog,
    });
  });

  try {
    // Límite de solicitudes por IP
    const grupo = esApi
      ? url.pathname === '/api/errores' ? 'errores'
        : req.method === 'GET' || req.method === 'HEAD' ? 'api' : 'escritura'
      : esEstatico ? null : 'paginas';
    if (grupo) {
      const l = seg.limitar(grupo, ip);
      if (l.excedido) {
        if (l.primeraVez) {
          mon.registrar({ tipo: 'limite', nivel: 'aviso', mensaje: `Límite de solicitudes superado (${grupo})`, ruta: url.pathname, ip: seg.ipAnonima(ip) });
          const recientes = db.db.prepare("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'limite' AND ts > ?").get(Date.now() - 5 * 60 * 1000).n;
          if (recientes >= 20) mon.alertar('Posible ataque', `${recientes} bloqueos por exceso de solicitudes en 5 minutos.`, { clave: 'limite:rafaga' });
        }
        return enviar(res, req, 429, { error: 'Demasiadas solicitudes. Intenta de nuevo en un momento.' }, { 'Retry-After': String(l.reintentar) });
      }
    }

    if (esApi) {
      if (url.pathname === '/api/paquete' && (req.method === 'GET' || req.method === 'HEAD')) return servirPaquete(req, res);
      if (req.method !== 'GET' && req.method !== 'HEAD' && !seg.origenValido(req)) {
        return enviar(res, req, 403, { error: 'Origen no permitido' });
      }
      rolLog = url.pathname.startsWith('/api/admin/') ? 'admin' : url.pathname.startsWith('/api/dev/') ? 'dev' : null;
      return await api(req, res, url, ip);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return enviar(res, req, 405, 'Método no permitido');
    if (url.pathname === '/salud') return salud(req, res);
    if (url.pathname === '/instalar.ps1') {
      const script = scriptInstalador(origenPublico(req));
      return enviar(res, req, 200, script, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      });
    }
    const modelo = /^\/modelo\/([a-z0-9-]{1,40})\/?$/.exec(url.pathname);
    if (modelo) return servirModelo(req, res, modelo[1]);
    if (!(await servirEstatico(req, res, url.pathname))) {
      if (!(await servirEstatico(req, res, '/404.html', 404))) enviar(res, req, 404, 'No encontrado');
    }
  } catch (err) {
    const estado = err.status || 500;
    if (estado >= 500) mon.errorServidor(err, { metodo: req.method, ruta: url.pathname, ip: seg.ipAnonima(ip) });
    if (!res.headersSent) {
      enviar(res, req, estado, { error: estado >= 500 ? 'Error del servidor' : err.message, ...(err.extra || {}) });
    }
  }
});

server.headersTimeout = 15000;
server.requestTimeout = 60000;
server.keepAliveTimeout = 5000;

// ---------- arranque ----------
function asegurarClaves() {
  const archivo = path.join(cfg.DATA_DIR, 'clave-inicial.txt');
  for (const rol of ['admin', 'dev']) {
    if (db.credenciales.obtener(rol)) continue;
    const clave = 'azul-' + crypto.randomBytes(9).toString('base64url');
    seg.guardarClave(rol, clave, true);
    const nombre = rol === 'admin' ? 'Panel de gerencia (/admin)' : 'Panel del programador (/programador)';
    fs.appendFileSync(archivo, `${nombre}: ${clave}\n(Se pide cambiarla al entrar por primera vez)\n\n`);
    console.log(`Se creó la contraseña inicial del ${nombre}. Está en ${archivo}`);
  }
}

db.migrarDatosAnteriores((m) => mon.registrar({ tipo: 'sistema', mensaje: m }));
asegurarClaves();
catalogo.invalidar();
mon.limpiar();

process.on('unhandledRejection', (razon) => {
  mon.errorServidor(razon instanceof Error ? razon : new Error(String(razon)), { ruta: 'promesa sin capturar' });
});
process.on('uncaughtException', (err) => {
  mon.errorServidor(err, { ruta: 'excepción sin capturar' });
  setTimeout(() => process.exit(1), 1500);
});

function apagar(senal) {
  mon.registrar({ tipo: 'sistema', mensaje: `Servidor detenido (${senal})` });
  server.close(() => {
    db.cerrar();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGINT', () => apagar('SIGINT'));

server.listen(cfg.PORT, () => {
  const v = cfg.VERSION;
  mon.registrar({ tipo: 'sistema', mensaje: `Servidor iniciado (v${v.version} · ${v.commit} · sirviendo ${path.basename(cfg.WEB_DIR)})` });
  if (cfg.PROD) mon.alertar('Servidor iniciado', `Versión ${v.version} (${v.commit}). Si no lo reiniciaste tú, revisa el panel del programador.`, { prioridad: 'low', clave: 'inicio', cadaMinutos: 1 });
  console.log(`Óptica Azul en http://localhost:${cfg.PORT}  ·  gerencia: /admin  ·  programador: /programador`);
});
