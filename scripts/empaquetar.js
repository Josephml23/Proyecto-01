// Prepara un ZIP con todo lo necesario para llevar Óptica Azul a otra
// computadora: el código, el lanzador, el instalador y un respaldo de los
// datos actuales (modelos, fotos y contraseñas).
// Uso: node scripts/empaquetar.js  -> entrega/OpticaAzul-para-otra-PC.zip

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, execSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXCLUIR = /^(node_modules|dist|dist\.tmp|\.git|assets|\.taste-skill|herramientas|data|respaldos|entrega)(\/|$)/;

// 1) Respaldo fresco de los datos
execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, 'respaldo.js'), 'crear'], { stdio: 'inherit' });
const respaldos = fs.readdirSync(path.join(ROOT, 'respaldos')).filter((f) => f.endsWith('.zip')).sort();
const ultimo = respaldos[respaldos.length - 1];

// 2) Archivos del proyecto (los mismos que irían a Git, más los nuevos sin subir)
let archivos;
try {
  archivos = execSync('git ls-files --cached --others --exclude-standard', { cwd: ROOT }).toString().split('\n').filter(Boolean);
} catch {
  console.error('Se necesita Git para listar los archivos del proyecto.');
  process.exit(1);
}
archivos = archivos.filter((f) => !EXCLUIR.test(f) && fs.existsSync(path.join(ROOT, f)));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-paquete-'));
const base = path.join(tmp, 'OpticaAzul');
for (const f of archivos) {
  const destino = path.join(base, f);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.copyFileSync(path.join(ROOT, f), destino);
}
fs.mkdirSync(path.join(base, 'respaldos'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'respaldos', ultimo), path.join(base, 'respaldos', ultimo));

// 3) ZIP final
const salida = path.join(ROOT, 'entrega', 'OpticaAzul-para-otra-PC.zip');
fs.mkdirSync(path.dirname(salida), { recursive: true });
execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${base}' -DestinationPath '${salida}' -Force`], { stdio: 'inherit' });
fs.rmSync(tmp, { recursive: true, force: true });

const mb = (fs.statSync(salida).size / 1048576).toFixed(1);
console.log(`\nListo: ${salida} (${mb} MB, ${archivos.length} archivos + respaldo ${ultimo})`);
console.log('Cópialo a la otra PC (USB, Drive, etc.), descomprímelo y ejecuta «Instalar Optica Azul.bat».');
