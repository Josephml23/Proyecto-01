// Crea o cambia la contraseña de un panel en la base de datos Turso.
// Requiere las variables TURSO_URL y TURSO_TOKEN en el entorno.
//
// Uso:
//   node scripts/set-password-turso.js "nueva-clave"                  (admin)
//   node scripts/set-password-turso.js --programador "nueva-clave"    (programador)
//
// También puedes usar un archivo .env en la raíz del proyecto:
//   TURSO_URL=libsql://...
//   TURSO_TOKEN=eyJ...

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Cargar .env si existe
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const linea of fs.readFileSync(envPath, 'utf-8').split('\n')) {
    const m = linea.match(/^\s*([\w]+)\s*=\s*(.+?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

if (!process.env.TURSO_URL || !process.env.TURSO_TOKEN) {
  console.error('Faltan las variables TURSO_URL y TURSO_TOKEN.');
  console.error('Defínelas en el entorno o en un archivo .env en la raíz del proyecto.');
  process.exit(1);
}

const args = process.argv.slice(2);
const rol = args.includes('--programador') ? 'dev' : 'admin';
const clave = args.filter((a) => !a.startsWith('--'))[0];

if (typeof clave !== 'string' || clave.length < 10) {
  console.error('La contraseña debe tener al menos 10 caracteres.');
  console.error('Uso: node scripts/set-password-turso.js [--programador] "tu-clave"');
  process.exit(1);
}
if (clave.length > 128) {
  console.error('La contraseña es demasiado larga.');
  process.exit(1);
}
if (!/[a-zA-Z]/.test(clave) || !/\d/.test(clave)) {
  console.error('Usa letras y números en la contraseña.');
  process.exit(1);
}

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function hashClave(texto) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(texto, salt, 64, SCRYPT);
  return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}

async function main() {
  const { createClient } = require('@libsql/client');
  const db = createClient({
    url: process.env.TURSO_URL,
    authToken: process.env.TURSO_TOKEN,
  });

  // Asegurar que el schema existe
  const version = await db.execute('PRAGMA user_version');
  if (!version.rows[0] || version.rows[0].user_version < 2) {
    console.log('Inicializando schema...');
    await db.batch([
      `CREATE TABLE IF NOT EXISTS productos (
        id TEXT PRIMARY KEY,
        nombre TEXT NOT NULL CHECK (length(nombre) BETWEEN 1 AND 80),
        marca TEXT NOT NULL CHECK (length(marca) BETWEEN 1 AND 60),
        categoria TEXT NOT NULL CHECK (length(categoria) BETWEEN 1 AND 60),
        publico TEXT NOT NULL DEFAULT 'unisex' CHECK (publico IN ('unisex','mujer','hombre','infantil')),
        descripcion TEXT NOT NULL DEFAULT '' CHECK (length(descripcion) <= 400),
        visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0,1)),
        imagenes TEXT NOT NULL DEFAULT '[]',
        creado TEXT NOT NULL,
        actualizado TEXT
      )`,
      `CREATE VIEW IF NOT EXISTS productos_publicos AS
        SELECT id, nombre, marca, categoria, publico, descripcion, imagenes, creado
        FROM productos WHERE visible = 1`,
      `CREATE TABLE IF NOT EXISTS credenciales (
        rol TEXT PRIMARY KEY CHECK (rol IN ('admin','dev')),
        salt TEXT NOT NULL,
        hash TEXT NOT NULL,
        debe_cambiar INTEGER NOT NULL DEFAULT 0,
        actualizado TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS sesiones (
        token_hash TEXT PRIMARY KEY,
        rol TEXT NOT NULL CHECK (rol IN ('admin','dev')),
        creada INTEGER NOT NULL,
        expira INTEGER NOT NULL,
        ip TEXT,
        agente TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS sesiones_expira ON sesiones (expira)`,
      `CREATE TABLE IF NOT EXISTS categorias (
        id TEXT PRIMARY KEY,
        nombre TEXT NOT NULL UNIQUE CHECK (length(nombre) BETWEEN 1 AND 60),
        orden INTEGER NOT NULL DEFAULT 0,
        creado TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS marcas (
        id TEXT PRIMARY KEY,
        nombre TEXT NOT NULL UNIQUE CHECK (length(nombre) BETWEEN 1 AND 60),
        orden INTEGER NOT NULL DEFAULT 0,
        creado TEXT NOT NULL
      )`,
    ]);
  }

  const { salt, hash } = hashClave(clave);
  const ahora = new Date().toISOString();

  await db.execute({
    sql: `INSERT INTO credenciales (rol, salt, hash, debe_cambiar, actualizado)
          VALUES (?, ?, ?, 0, ?)
          ON CONFLICT (rol) DO UPDATE SET salt = ?, hash = ?, debe_cambiar = 0, actualizado = ?`,
    args: [rol, salt, hash, ahora, salt, hash, ahora],
  });

  const nombre = rol === 'admin' ? 'de gerencia' : 'del programador';
  console.log(`Contraseña del panel ${nombre} guardada en Turso.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
