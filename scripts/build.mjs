// Compila el front end en dist/: minifica JS, CSS y HTML (sin source maps),
// pone un código único en el nombre de cada archivo para poder guardarlo en
// caché por un año, y deja copias comprimidas (.br y .gz) listas para servir.
// Uso: npm run build

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'public');
const OUT = path.join(ROOT, 'dist');
const TMP = path.join(ROOT, 'dist.tmp');

const inicio = Date.now();
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(path.join(TMP, 'assets'), { recursive: true });

const hash = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
const mapa = {}; // ruta original (relativa a public) -> ruta con código

function emitir(rel, buf) {
  const ext = path.extname(rel);
  const base = path.basename(rel, ext);
  const destinoRel = path.posix.join('assets', `${base}.${hash(buf)}${ext}`);
  fs.writeFileSync(path.join(TMP, destinoRel), buf);
  mapa[rel] = destinoRel;
}

// ---------- JavaScript ----------
for (const rel of [].concat(
  fs.readdirSync(path.join(SRC, 'js')).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f),
  ['vendor/gsap.min.js'],
)) {
  const codigo = fs.readFileSync(path.join(SRC, rel), 'utf8');
  const r = rel.startsWith('vendor/')
    ? { code: codigo }
    : await transform(codigo, { minify: true, target: 'es2019', legalComments: 'none', sourcemap: false, charset: 'utf8' });
  emitir(rel, Buffer.from(r.code));
}

// ---------- CSS (Tailwind ya lo genera minificado) ----------
{
  const css = fs.readFileSync(path.join(SRC, 'css/app.css'), 'utf8');
  const r = await transform(css, { loader: 'css', minify: true, legalComments: 'none', sourcemap: false, charset: 'utf8' });
  emitir('css/app.css', Buffer.from(r.code));
}

// ---------- imágenes ----------
function recorrer(dir) {
  return fs.readdirSync(path.join(SRC, dir), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? recorrer(path.posix.join(dir, d.name)) : [path.posix.join(dir, d.name)]);
}
for (const rel of recorrer('img')) emitir(rel, fs.readFileSync(path.join(SRC, rel)));

// ---------- HTML ----------
function reescribir(html) {
  // Referencias a archivos (con o sin barra inicial y con o sin ?v=)
  return html.replace(/(["'(])\/?((?:js|css|img|vendor)\/[^"')?#\s]+)(\?v=\d+)?(?=["')])/g, (todo, antes, rel) =>
    mapa[rel] ? `${antes}/${mapa[rel]}` : todo);
}

function minificarHtml(html) {
  return html
    .replace(/<!--(?!\[if)[\s\S]*?-->/g, '')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/>\s{2,}</g, '> <')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

for (const f of fs.readdirSync(SRC).filter((x) => x.endsWith('.html'))) {
  const html = minificarHtml(reescribir(fs.readFileSync(path.join(SRC, f), 'utf8')));
  fs.writeFileSync(path.join(TMP, f), html);
}

// ---------- archivos que se copian tal cual ----------
fs.copyFileSync(path.join(SRC, 'robots.txt'), path.join(TMP, 'robots.txt'));
fs.mkdirSync(path.join(TMP, 'data'), { recursive: true });
fs.copyFileSync(path.join(SRC, 'data/creditos.txt'), path.join(TMP, 'data/creditos.txt'));

// ---------- versión ----------
let commit = 'local';
try { commit = execSync('git rev-parse --short HEAD', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch {}
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
fs.writeFileSync(path.join(TMP, 'version.json'), JSON.stringify({ version: pkg.version, commit, fecha: new Date().toISOString() }));

// ---------- copias comprimidas ----------
let original = 0;
let comprimido = 0;
function comprimir(dir) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, d.name);
    if (d.isDirectory()) { comprimir(f); continue; }
    if (!/\.(html|css|js|txt|svg|json)$/.test(d.name) || d.name === 'version.json') continue;
    const buf = fs.readFileSync(f);
    const br = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } });
    fs.writeFileSync(f + '.br', br);
    fs.writeFileSync(f + '.gz', zlib.gzipSync(buf, { level: 9 }));
    original += buf.length;
    comprimido += br.length;
  }
}
comprimir(TMP);

// Reemplazo atómico: el servidor nunca ve una carpeta a medio construir
fs.rmSync(OUT, { recursive: true, force: true });
fs.renameSync(TMP, OUT);

const kb = (n) => (n / 1024).toFixed(1) + ' KB';
console.log(`Build listo en ${Date.now() - inicio} ms · texto ${kb(original)} → ${kb(comprimido)} con brotli · v${pkg.version} (${commit})`);
