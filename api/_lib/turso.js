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

async function inicializarSchema() {
  const version = await uno('PRAGMA user_version');
  if (version && version.user_version >= 1) return;
  await client().executeMultiple(`
    CREATE TABLE IF NOT EXISTS productos (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL CHECK (length(nombre) BETWEEN 1 AND 80),
      marca TEXT NOT NULL CHECK (length(marca) BETWEEN 1 AND 60),
      categoria TEXT NOT NULL CHECK (categoria IN ('oftalmica','sol','deportiva','lectura')),
      publico TEXT NOT NULL DEFAULT 'unisex' CHECK (publico IN ('unisex','mujer','hombre','infantil')),
      descripcion TEXT NOT NULL DEFAULT '' CHECK (length(descripcion) <= 400),
      visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0,1)),
      imagenes TEXT NOT NULL DEFAULT '[]',
      creado TEXT NOT NULL,
      actualizado TEXT
    );
    CREATE VIEW IF NOT EXISTS productos_publicos AS
      SELECT id, nombre, marca, categoria, publico, descripcion, imagenes, creado
      FROM productos WHERE visible = 1;
    CREATE TABLE IF NOT EXISTS credenciales (
      rol TEXT PRIMARY KEY CHECK (rol IN ('admin','dev')),
      salt TEXT NOT NULL,
      hash TEXT NOT NULL,
      debe_cambiar INTEGER NOT NULL DEFAULT 0,
      actualizado TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sesiones (
      token_hash TEXT PRIMARY KEY,
      rol TEXT NOT NULL CHECK (rol IN ('admin','dev')),
      creada INTEGER NOT NULL,
      expira INTEGER NOT NULL,
      ip TEXT,
      agente TEXT
    );
    CREATE INDEX IF NOT EXISTS sesiones_expira ON sesiones (expira);
    PRAGMA user_version = 1;
  `);
}

module.exports = { client, ejecutar, consultar, uno, inicializarSchema };
