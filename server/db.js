// Base de datos SQLite (incluida en Node, sin dependencias).
// El acceso pasa siempre por estas funciones: lo público solo lee la vista
// `productos_publicos` (modelos visibles), y escribir exige rol de gerencia.
// Es el equivalente a RLS para una app donde el navegador nunca toca la base.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const cfg = require('./config');

fs.mkdirSync(cfg.DATA_DIR, { recursive: true });
fs.mkdirSync(cfg.UPLOADS, { recursive: true });

const db = new DatabaseSync(cfg.DB_FILE);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
`);

// ---------- esquema con versiones ----------
const MIGRACIONES = [
  `
  CREATE TABLE productos (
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
  CREATE VIEW productos_publicos AS
    SELECT id, nombre, marca, categoria, publico, descripcion, imagenes, creado
    FROM productos WHERE visible = 1;

  CREATE TABLE credenciales (
    rol TEXT PRIMARY KEY CHECK (rol IN ('admin','dev')),
    salt TEXT NOT NULL,
    hash TEXT NOT NULL,
    debe_cambiar INTEGER NOT NULL DEFAULT 0,
    actualizado TEXT NOT NULL
  );

  CREATE TABLE sesiones (
    token_hash TEXT PRIMARY KEY,
    rol TEXT NOT NULL CHECK (rol IN ('admin','dev')),
    creada INTEGER NOT NULL,
    expira INTEGER NOT NULL,
    ip TEXT,
    agente TEXT
  );
  CREATE INDEX sesiones_expira ON sesiones (expira);

  CREATE TABLE eventos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    tipo TEXT NOT NULL,
    nivel TEXT NOT NULL DEFAULT 'info',
    mensaje TEXT,
    metodo TEXT,
    ruta TEXT,
    estado INTEGER,
    ms REAL,
    ip TEXT,
    rol TEXT,
    detalle TEXT
  );
  CREATE INDEX eventos_ts ON eventos (ts);
  CREATE INDEX eventos_tipo_ts ON eventos (tipo, ts);
  CREATE INDEX eventos_nivel_ts ON eventos (nivel, ts);
  `,
];

const versionActual = db.prepare('PRAGMA user_version').get().user_version;
for (let v = versionActual; v < MIGRACIONES.length; v++) {
  db.exec('BEGIN');
  try {
    db.exec(MIGRACIONES[v]);
    db.exec(`PRAGMA user_version = ${v + 1}`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// ---------- productos ----------
function fila(p) {
  if (!p) return null;
  return {
    id: p.id,
    nombre: p.nombre,
    marca: p.marca,
    categoria: p.categoria,
    publico: p.publico,
    descripcion: p.descripcion,
    visible: p.visible === undefined ? undefined : Boolean(p.visible),
    imagenes: JSON.parse(p.imagenes),
    creado: p.creado,
    actualizado: p.actualizado || undefined,
  };
}

const q = {
  publicos: db.prepare('SELECT * FROM productos_publicos ORDER BY creado DESC'),
  todos: db.prepare('SELECT * FROM productos ORDER BY creado DESC'),
  uno: db.prepare('SELECT * FROM productos WHERE id = ?'),
  unoPublico: db.prepare('SELECT * FROM productos_publicos WHERE id = ?'),
  insertar: db.prepare(`INSERT INTO productos (id, nombre, marca, categoria, publico, descripcion, visible, imagenes, creado)
    VALUES (:id, :nombre, :marca, :categoria, :publico, :descripcion, :visible, :imagenes, :creado)`),
  actualizar: db.prepare(`UPDATE productos SET nombre = :nombre, marca = :marca, categoria = :categoria, publico = :publico,
    descripcion = :descripcion, visible = :visible, imagenes = :imagenes, actualizado = :actualizado WHERE id = :id`),
  borrar: db.prepare('DELETE FROM productos WHERE id = ?'),
  contar: db.prepare('SELECT COUNT(*) AS n, SUM(visible) AS visibles FROM productos'),
};

function exigir(rol, permitidos) {
  if (!permitidos.includes(rol)) {
    throw Object.assign(new Error('Sin permiso para esta operación'), { status: 403 });
  }
}

const productos = {
  // rol: 'publico' | 'admin' | 'dev'
  listar(rol) {
    return (rol === 'publico' ? q.publicos : q.todos).all().map(fila);
  },
  obtener(rol, id) {
    return fila((rol === 'publico' ? q.unoPublico : q.uno).get(id));
  },
  crear(rol, p) {
    exigir(rol, ['admin']);
    q.insertar.run({ ...p, visible: p.visible ? 1 : 0, imagenes: JSON.stringify(p.imagenes) });
    return this.obtener('admin', p.id);
  },
  guardar(rol, p) {
    exigir(rol, ['admin']);
    q.actualizar.run({
      id: p.id, nombre: p.nombre, marca: p.marca, categoria: p.categoria, publico: p.publico,
      descripcion: p.descripcion, visible: p.visible ? 1 : 0, imagenes: JSON.stringify(p.imagenes),
      actualizado: new Date().toISOString(),
    });
    return this.obtener('admin', p.id);
  },
  borrar(rol, id) {
    exigir(rol, ['admin']);
    q.borrar.run(id);
  },
  contar() {
    const r = q.contar.get();
    return { total: r.n, visibles: r.visibles || 0 };
  },
};

// ---------- credenciales y sesiones ----------
const qc = {
  get: db.prepare('SELECT * FROM credenciales WHERE rol = ?'),
  set: db.prepare(`INSERT INTO credenciales (rol, salt, hash, debe_cambiar, actualizado) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(rol) DO UPDATE SET salt = excluded.salt, hash = excluded.hash, debe_cambiar = excluded.debe_cambiar, actualizado = excluded.actualizado`),
  sesionNueva: db.prepare('INSERT INTO sesiones (token_hash, rol, creada, expira, ip, agente) VALUES (?, ?, ?, ?, ?, ?)'),
  sesion: db.prepare('SELECT * FROM sesiones WHERE token_hash = ? AND expira > ?'),
  sesionBorrar: db.prepare('DELETE FROM sesiones WHERE token_hash = ?'),
  sesionesRol: db.prepare('DELETE FROM sesiones WHERE rol = ? AND token_hash <> ?'),
  sesionesVencidas: db.prepare('DELETE FROM sesiones WHERE expira <= ?'),
  sesionesActivas: db.prepare('SELECT rol, COUNT(*) AS n FROM sesiones WHERE expira > ? GROUP BY rol'),
};

const credenciales = {
  obtener: (rol) => qc.get.get(rol),
  guardar(rol, salt, hash, debeCambiar) {
    qc.set.run(rol, salt, hash, debeCambiar ? 1 : 0, new Date().toISOString());
  },
};

const sesiones = {
  crear(token, rol, horas, ip, agente) {
    const ahora = Date.now();
    qc.sesionNueva.run(hashToken(token), rol, ahora, ahora + horas * 3600 * 1000, ip, String(agente || '').slice(0, 200));
  },
  obtener: (token) => qc.sesion.get(hashToken(token), Date.now()),
  borrar: (token) => qc.sesionBorrar.run(hashToken(token)),
  // Al cambiar la clave se cierran las demás sesiones de ese rol
  cerrarOtras: (rol, token) => qc.sesionesRol.run(rol, hashToken(token)),
  limpiar: () => qc.sesionesVencidas.run(Date.now()),
  activas: () => qc.sesionesActivas.all(Date.now()),
};

function hashToken(t) {
  return crypto.createHash('sha256').update(String(t)).digest('hex');
}

// ---------- datos iniciales y migración desde la versión anterior ----------
function migrarDatosAnteriores(log) {
  const viejoJson = path.join(cfg.DATA_DIR, 'productos.json');
  const viejoAuth = path.join(cfg.DATA_DIR, 'auth.json');
  const viejasFotos = path.join(cfg.ROOT, 'public', 'uploads');

  // Fotos que antes vivían en public/uploads
  if (fs.existsSync(viejasFotos)) {
    for (const f of fs.readdirSync(viejasFotos)) {
      const destino = path.join(cfg.UPLOADS, f);
      if (!fs.existsSync(destino)) fs.copyFileSync(path.join(viejasFotos, f), destino);
    }
  }

  if (productos.contar().total === 0) {
    let origen = null;
    if (fs.existsSync(viejoJson)) origen = viejoJson;
    else if (fs.existsSync(path.join(cfg.SEED_DIR, 'productos.json'))) origen = path.join(cfg.SEED_DIR, 'productos.json');
    if (origen) {
      const lista = JSON.parse(fs.readFileSync(origen, 'utf8'));
      const semilla = path.join(cfg.SEED_DIR, 'uploads');
      db.exec('BEGIN');
      for (const p of lista) {
        for (const u of p.imagenes) {
          const nombre = path.basename(u);
          const destino = path.join(cfg.UPLOADS, nombre);
          if (!fs.existsSync(destino) && fs.existsSync(path.join(semilla, nombre))) {
            fs.copyFileSync(path.join(semilla, nombre), destino);
          }
        }
        q.insertar.run({
          id: p.id, nombre: p.nombre, marca: p.marca, categoria: p.categoria, publico: p.publico || 'unisex',
          descripcion: p.descripcion || '', visible: p.visible === false ? 0 : 1,
          imagenes: JSON.stringify(p.imagenes), creado: p.creado || new Date().toISOString(),
        });
      }
      db.exec('COMMIT');
      if (origen === viejoJson) fs.renameSync(viejoJson, viejoJson + '.migrado');
      log(`Catálogo cargado en la base de datos (${lista.length} modelos)`);
    }
  }

  if (!credenciales.obtener('admin') && fs.existsSync(viejoAuth)) {
    const a = JSON.parse(fs.readFileSync(viejoAuth, 'utf8'));
    // La clave inicial se generó automáticamente: se pide cambiarla al entrar
    credenciales.guardar('admin', a.salt, a.hash, true);
    fs.renameSync(viejoAuth, viejoAuth + '.migrado');
    log('Contraseña del panel de gerencia migrada a la base de datos');
  }
}

function tamanoBase() {
  let total = 0;
  for (const f of [cfg.DB_FILE, cfg.DB_FILE + '-wal']) {
    try { total += fs.statSync(f).size; } catch {}
  }
  return total;
}

function cerrar() {
  try { db.close(); } catch {}
}

module.exports = { db, productos, credenciales, sesiones, migrarDatosAnteriores, tamanoBase, cerrar };
