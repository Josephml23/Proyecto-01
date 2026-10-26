// Respaldo y restauración de los datos de la tienda: base de datos
// (modelos, contraseñas cifradas, registros) y fotos subidas.
// Uso:
//   node scripts/respaldo.js crear                 -> respaldos/respaldo-optica-azul-AAAA-MM-DD-HHmm.zip
//   node scripts/respaldo.js restaurar <archivo.zip>

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const accion = process.argv[2];

function powershell(cmd) {
  execFileSync('powershell.exe', ['-NoProfile', '-Command', cmd], { stdio: 'inherit' });
}

function crear() {
  const db = path.join(DATA, 'optica.db');
  if (!fs.existsSync(db)) {
    console.error('No hay base de datos que respaldar en ' + DATA);
    process.exit(1);
  }
  const fecha = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-respaldo-'));
  // VACUUM INTO crea una copia consistente aunque el servidor esté encendido
  const conexion = new DatabaseSync(db);
  conexion.exec(`VACUUM INTO '${path.join(tmp, 'optica.db').replace(/'/g, "''")}'`);
  conexion.close();
  fs.cpSync(path.join(DATA, 'uploads'), path.join(tmp, 'uploads'), { recursive: true });
  const clave = path.join(DATA, 'clave-inicial.txt');
  if (fs.existsSync(clave)) fs.copyFileSync(clave, path.join(tmp, 'clave-inicial.txt'));

  const destino = path.join(ROOT, 'respaldos', `respaldo-optica-azul-${fecha}.zip`);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  powershell(`Compress-Archive -Path '${tmp}\\*' -DestinationPath '${destino}' -Force`);
  fs.rmSync(tmp, { recursive: true, force: true });
  const n = fs.readdirSync(path.join(DATA, 'uploads')).length;
  console.log(`Respaldo creado: ${destino}  (${n} fotos)`);
}

function restaurar(zip) {
  if (!zip || !fs.existsSync(zip)) {
    console.error('Indica el archivo .zip del respaldo.');
    process.exit(1);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-restaurar-'));
  powershell(`Expand-Archive -Path '${path.resolve(zip)}' -DestinationPath '${tmp}' -Force`);
  if (!fs.existsSync(path.join(tmp, 'optica.db'))) {
    console.error('Ese archivo no parece un respaldo de Óptica Azul.');
    process.exit(1);
  }
  fs.mkdirSync(DATA, { recursive: true });
  for (const f of ['optica.db', 'optica.db-wal', 'optica.db-shm']) fs.rmSync(path.join(DATA, f), { force: true });
  fs.copyFileSync(path.join(tmp, 'optica.db'), path.join(DATA, 'optica.db'));
  fs.rmSync(path.join(DATA, 'uploads'), { recursive: true, force: true });
  fs.cpSync(path.join(tmp, 'uploads'), path.join(DATA, 'uploads'), { recursive: true });
  if (fs.existsSync(path.join(tmp, 'clave-inicial.txt'))) {
    fs.copyFileSync(path.join(tmp, 'clave-inicial.txt'), path.join(DATA, 'clave-inicial.txt'));
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('Datos restaurados: modelos, fotos y contraseñas.');
}

if (accion === 'crear') crear();
else if (accion === 'restaurar') restaurar(process.argv[3]);
else {
  console.log('Uso: node scripts/respaldo.js crear | restaurar <archivo.zip>');
  process.exit(1);
}
