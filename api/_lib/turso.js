const { createClient } = require('@libsql/client');

let _client;
function client() {
  if (!_client) {
    _client = createClient({
      url: process.env.TURSO_URL,
      authToken: process.env.TURSO_TOKEN,
    });
  }
  return _client;
}

async function ejecutar(sql, args = []) {
  return client().execute({ sql, args });
}

async function consultar(sql, args = []) {
  const r = await ejecutar(sql, args);
  return r.rows;
}

async function uno(sql, args = []) {
  const filas = await consultar(sql, args);
  return filas[0] || null;
}

let _schemaOk = false;
async function inicializarSchema() {
  if (_schemaOk) return;
  const tiene = await uno("SELECT name FROM sqlite_master WHERE type='table' AND name='categorias'");
  if (tiene) { _schemaOk = true; return; }
  await client().batch([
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
  const cats = await consultar('SELECT COUNT(*) AS n FROM categorias');
  if (!cats[0] || cats[0].n === 0) {
    const ahora = new Date().toISOString();
    await client().batch([
      { sql: 'INSERT OR IGNORE INTO categorias (id, nombre, orden, creado) VALUES (?, ?, ?, ?)', args: ['oftalmica', 'Montura oftálmica', 0, ahora] },
      { sql: 'INSERT OR IGNORE INTO categorias (id, nombre, orden, creado) VALUES (?, ?, ?, ?)', args: ['sol', 'Gafas de sol', 1, ahora] },
      { sql: 'INSERT OR IGNORE INTO categorias (id, nombre, orden, creado) VALUES (?, ?, ?, ?)', args: ['deportiva', 'Deportiva', 2, ahora] },
      { sql: 'INSERT OR IGNORE INTO categorias (id, nombre, orden, creado) VALUES (?, ?, ?, ?)', args: ['lectura', 'Lectura', 3, ahora] },
    ]);
  }
  _schemaOk = true;
}

module.exports = { client, ejecutar, consultar, uno, inicializarSchema };
