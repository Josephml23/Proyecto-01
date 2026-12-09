const crypto = require('node:crypto');
const { inicializarSchema, ejecutar, consultar, uno } = require('./_lib/turso');
const seg = require('./_lib/seguridad');
const img = require('./_lib/imagenes');

const PUBLICOS = ['unisex', 'mujer', 'hombre', 'infantil'];
const MAX_FOTOS = 8;
const MAX_BODY = 40 * 1024 * 1024;

function error(estado, mensaje, extra) {
  return Object.assign(new Error(mensaje), { status: estado, extra });
}

function texto(valor, campo, max, requerido = true) {
  const v = typeof valor === 'string' ? valor.trim() : '';
  if (requerido && !v) throw error(400, `Falta ${campo}`);
  if (v.length > max) throw error(400, `${campo} es demasiado largo`);
  return v;
}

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

function enviar(res, estado, cuerpo, extra = {}) {
  const json = typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo);
  const tipo = typeof cuerpo === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8';
  res.setHeader('Content-Type', tipo);
  res.setHeader('Content-Security-Policy', seg.CSP);
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.status(estado).end(json);
}

function listaFotos(body) {
  const fotos = Array.isArray(body.fotos) ? body.fotos : [body.foto1, body.foto2];
  const limpias = fotos.filter((f) => typeof f === 'string' && f);
  if (limpias.length > MAX_FOTOS) throw error(400, `Máximo ${MAX_FOTOS} fotos por modelo`);
  return limpias;
}

async function leerBody(req) {
  return new Promise((resolve, reject) => {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
      return reject(error(415, 'Se esperaba JSON'));
    }
    let tam = 0;
    const partes = [];
    req.on('data', (c) => {
      tam += c.length;
      if (tam > MAX_BODY) { reject(error(413, 'La solicitud pesa demasiado')); req.destroy(); }
      else partes.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(partes).toString('utf8') || '{}')); }
      catch { reject(error(400, 'JSON inválido')); }
    });
    req.on('error', reject);
  });
}

// ---------- login/logout compartido ----------
async function iniciarSesion(req, res, rol) {
  const body = await leerBody(req);
  const r = await seg.verificarClave(rol, body.clave);
  if (!r.existe) throw error(503, 'Aún no hay contraseña. Ejecuta: npm run clave');
  if (!r.ok) throw error(401, 'Contraseña incorrecta');
  const s = await seg.abrirSesion(rol, req);
  return enviar(res, 200, { ok: true, debeCambiar: r.debeCambiar }, { 'Set-Cookie': s.cookie });
}

async function cambiarClave(req, res, rol, sesion) {
  const body = await leerBody(req);
  const r = await seg.verificarClave(rol, body.actual);
  if (!r.ok) throw error(400, 'La contraseña actual no es correcta.');
  const problema = seg.validarNuevaClave(body.nueva);
  if (problema) throw error(400, problema);
  if (body.nueva === body.actual) throw error(400, 'La nueva contraseña debe ser distinta de la actual.');
  await seg.guardarClave(rol, body.nueva, false);
  await seg.cerrarOtras(rol, sesion.token);
  return enviar(res, 200, { ok: true });
}

// ---------- handler principal ----------
module.exports = async function handler(req, res) {
  const url = new URL(req.url, `https://${req.headers.host}`);
  const ruta = url.pathname;
  const m = req.method;

  try {
    await inicializarSchema();

    // CSRF: escrituras solo desde el mismo origen
    if (m !== 'GET' && m !== 'HEAD' && !seg.origenValido(req)) {
      throw error(403, 'Origen no válido');
    }

    // --- Público ---
    if (ruta === '/api/productos' && (m === 'GET' || m === 'HEAD')) {
      const filas = await consultar('SELECT * FROM productos_publicos ORDER BY creado DESC');
      const cats = await consultar('SELECT id, nombre FROM categorias ORDER BY orden, nombre');
      const catMap = {};
      cats.forEach(function (c) { catMap[c.id] = c.nombre; });
      const resultado = filas.map(function (p) {
        const r = fila(p);
        r.categoriaNombre = catMap[r.categoria] || r.categoria;
        return r;
      });
      return enviar(res, 200, resultado, { 'Cache-Control': 'no-store' });
    }

    if (ruta === '/api/categorias' && (m === 'GET' || m === 'HEAD')) {
      const cats = await consultar('SELECT id, nombre FROM categorias ORDER BY orden, nombre');
      return enviar(res, 200, cats, { 'Cache-Control': 'no-store' });
    }

    if (ruta === '/api/errores' && m === 'POST') {
      await leerBody(req);
      return enviar(res, 204, '');
    }

    // --- Gerencia ---
    if (ruta === '/api/login' && m === 'POST') return iniciarSesion(req, res, 'admin');
    if (ruta === '/api/logout' && m === 'POST') {
      return enviar(res, 200, { ok: true }, { 'Set-Cookie': await seg.cerrarSesion(req, 'admin') });
    }

    if (ruta.startsWith('/api/admin/')) {
      const sesion = await seg.sesionDe(req, 'admin');
      if (!sesion) throw error(401, 'Inicia sesión');
      const cred = await uno('SELECT debe_cambiar FROM credenciales WHERE rol = ?', ['admin']);
      const debeCambiar = Boolean(cred?.debe_cambiar);

      if (ruta === '/api/admin/sesion' && m === 'GET') return enviar(res, 200, { ok: true, debeCambiar });
      if (ruta === '/api/admin/clave' && m === 'POST') return cambiarClave(req, res, 'admin', sesion);
      if (debeCambiar) throw error(403, 'Cambia la contraseña inicial para continuar.', { debeCambiar: true });

      // --- Categorías ---
      if (ruta === '/api/admin/categorias' && m === 'GET') {
        const filas2 = await consultar('SELECT * FROM categorias ORDER BY orden, nombre');
        return enviar(res, 200, filas2);
      }
      if (ruta === '/api/admin/categorias' && m === 'POST') {
        const body = await leerBody(req);
        const nombre = texto(body.nombre, 'el nombre de la categoría', 60);
        const id = nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || crypto.randomUUID().slice(0, 8);
        const max = await uno('SELECT MAX(orden) AS m FROM categorias');
        await ejecutar('INSERT INTO categorias (id, nombre, orden, creado) VALUES (?, ?, ?, ?)', [id, nombre, (max?.m ?? -1) + 1, new Date().toISOString()]);
        return enviar(res, 201, { id, nombre });
      }
      const cm = /^\/api\/admin\/categorias\/([a-z0-9-]{1,60})$/.exec(ruta);
      if (cm) {
        if (m === 'PATCH') {
          const body = await leerBody(req);
          const nombre = texto(body.nombre, 'el nombre de la categoría', 60);
          await ejecutar('UPDATE categorias SET nombre = ? WHERE id = ?', [nombre, cm[1]]);
          return enviar(res, 200, { id: cm[1], nombre });
        }
        if (m === 'DELETE') {
          const enUso = await uno('SELECT COUNT(*) AS n FROM productos WHERE categoria = ?', [cm[1]]);
          if (enUso?.n > 0) throw error(400, 'No se puede eliminar: hay ' + enUso.n + ' modelo(s) con esta categoría.');
          await ejecutar('DELETE FROM categorias WHERE id = ?', [cm[1]]);
          return enviar(res, 200, { ok: true });
        }
      }

      // --- Marcas ---
      if (ruta === '/api/admin/marcas' && m === 'GET') {
        const filas3 = await consultar('SELECT * FROM marcas ORDER BY orden, nombre');
        return enviar(res, 200, filas3);
      }
      if (ruta === '/api/admin/marcas' && m === 'POST') {
        const body = await leerBody(req);
        const nombre = texto(body.nombre, 'el nombre de la marca', 60);
        const id = crypto.randomUUID().slice(0, 8);
        const max = await uno('SELECT MAX(orden) AS m FROM marcas');
        await ejecutar('INSERT INTO marcas (id, nombre, orden, creado) VALUES (?, ?, ?, ?)', [id, nombre, (max?.m ?? -1) + 1, new Date().toISOString()]);
        return enviar(res, 201, { id, nombre });
      }
      const mm = /^\/api\/admin\/marcas\/([a-z0-9-]{1,60})$/.exec(ruta);
      if (mm) {
        if (m === 'PATCH') {
          const body = await leerBody(req);
          const nombre = texto(body.nombre, 'el nombre de la marca', 60);
          await ejecutar('UPDATE marcas SET nombre = ? WHERE id = ?', [nombre, mm[1]]);
          return enviar(res, 200, { id: mm[1], nombre });
        }
        if (m === 'DELETE') {
          const marcaRow = await uno('SELECT nombre FROM marcas WHERE id = ?', [mm[1]]);
          if (marcaRow) {
            const enUso = await uno('SELECT COUNT(*) AS n FROM productos WHERE marca = ?', [marcaRow.nombre]);
            if (enUso?.n > 0) throw error(400, 'No se puede eliminar: hay ' + enUso.n + ' modelo(s) con esta marca.');
          }
          await ejecutar('DELETE FROM marcas WHERE id = ?', [mm[1]]);
          return enviar(res, 200, { ok: true });
        }
      }

      // --- Productos ---
      if (ruta === '/api/admin/productos' && m === 'GET') {
        const filas2 = await consultar('SELECT * FROM productos ORDER BY creado DESC');
        return enviar(res, 200, filas2.map(fila));
      }

      if (ruta === '/api/admin/productos' && m === 'POST') {
        const body = await leerBody(req);
        const id = crypto.randomUUID().slice(0, 8);
        const catValida = body.categoria ? await uno('SELECT id FROM categorias WHERE id = ?', [body.categoria]) : null;
        const nuevo = {
          id,
          nombre: texto(body.nombre, 'el nombre del modelo', 80),
          marca: texto(body.marca, 'la marca', 60),
          categoria: catValida ? body.categoria : null,
          publico: PUBLICOS.includes(body.publico) ? body.publico : 'unisex',
          descripcion: texto(body.descripcion, 'la descripción', 400, false),
          visible: body.visible !== false,
          imagenes: [],
          creado: new Date().toISOString(),
        };
        if (!nuevo.categoria) throw error(400, 'Elige una categoría');
        const fotos = listaFotos(body);
        if (!fotos.length) throw error(400, 'Sube al menos la foto principal');
        for (const f of fotos) nuevo.imagenes.push(await img.subir(f, id));
        await ejecutar(
          `INSERT INTO productos (id, nombre, marca, categoria, publico, descripcion, visible, imagenes, creado)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, nuevo.nombre, nuevo.marca, nuevo.categoria, nuevo.publico, nuevo.descripcion, nuevo.visible ? 1 : 0, JSON.stringify(nuevo.imagenes), nuevo.creado]
        );
        return enviar(res, 201, { ...nuevo, visible: Boolean(nuevo.visible) });
      }

      const pm = /^\/api\/admin\/productos\/([a-z0-9-]{1,40})$/.exec(ruta);
      if (pm) {
        const row = await uno('SELECT * FROM productos WHERE id = ?', [pm[1]]);
        const item = fila(row);
        if (!item) throw error(404, 'Ese modelo ya no existe');

        if (m === 'DELETE') {
          await Promise.all(item.imagenes.map(img.borrar));
          await ejecutar('DELETE FROM productos WHERE id = ?', [item.id]);
          return enviar(res, 200, { ok: true });
        }

        if (m === 'PATCH') {
          const body = await leerBody(req);
          if ('nombre' in body) item.nombre = texto(body.nombre, 'el nombre del modelo', 80);
          if ('marca' in body) item.marca = texto(body.marca, 'la marca', 60);
          if ('descripcion' in body) item.descripcion = texto(body.descripcion, 'la descripción', 400, false);
          if ('categoria' in body) {
            const catOk = body.categoria ? await uno('SELECT id FROM categorias WHERE id = ?', [body.categoria]) : null;
            if (!catOk) throw error(400, 'Categoría no válida');
            item.categoria = body.categoria;
          }
          if ('publico' in body && PUBLICOS.includes(body.publico)) item.publico = body.publico;
          if ('visible' in body) item.visible = Boolean(body.visible);
          if (Array.isArray(body.fotos)) {
            const fotos = listaFotos(body);
            if (!fotos.length) throw error(400, 'El modelo necesita al menos una foto');
            const nuevas = [];
            for (const f of fotos) {
              if (f.startsWith('data:')) nuevas.push(await img.subir(f, item.id));
              else if (item.imagenes.includes(f)) nuevas.push(f);
              else throw error(400, 'Una de las fotos ya no existe. Recarga el panel.');
            }
            await Promise.all(item.imagenes.filter((u) => !nuevas.includes(u)).map(img.borrar));
            item.imagenes = nuevas;
          }
          await ejecutar(
            `UPDATE productos SET nombre = ?, marca = ?, categoria = ?, publico = ?,
             descripcion = ?, visible = ?, imagenes = ?, actualizado = ? WHERE id = ?`,
            [item.nombre, item.marca, item.categoria, item.publico, item.descripcion, item.visible ? 1 : 0, JSON.stringify(item.imagenes), new Date().toISOString(), item.id]
          );
          return enviar(res, 200, item);
        }
      }
      throw error(404, 'No encontrado');
    }

    // --- Programador ---
    if (ruta === '/api/dev/login' && m === 'POST') return iniciarSesion(req, res, 'dev');
    if (ruta === '/api/dev/logout' && m === 'POST') {
      return enviar(res, 200, { ok: true }, { 'Set-Cookie': await seg.cerrarSesion(req, 'dev') });
    }
    if (ruta.startsWith('/api/dev/')) {
      const sesion = await seg.sesionDe(req, 'dev');
      if (!sesion) throw error(401, 'Inicia sesión');
      const cred = await uno('SELECT debe_cambiar FROM credenciales WHERE rol = ?', ['dev']);
      const debeCambiar = Boolean(cred?.debe_cambiar);

      if (ruta === '/api/dev/sesion' && m === 'GET') return enviar(res, 200, { ok: true, debeCambiar });
      if (ruta === '/api/dev/clave' && m === 'POST') return cambiarClave(req, res, 'dev', sesion);
      if (debeCambiar) throw error(403, 'Cambia la contraseña inicial para continuar.', { debeCambiar: true });

      if (ruta === '/api/dev/resumen' && m === 'GET') {
        const productos2 = await uno('SELECT COUNT(*) AS total, SUM(visible) AS visibles FROM productos');
        const sesiones2 = await consultar('SELECT rol, COUNT(*) AS n FROM sesiones WHERE expira > ? GROUP BY rol', [Date.now()]);
        return enviar(res, 200, {
          servidor: { version: process.env.npm_package_version || '1.2.0', entorno: 'vercel', node: process.version, host: 'vercel' },
          datos: { productos: { total: productos2?.total || 0, visibles: productos2?.visibles || 0 }, sesiones: sesiones2 },
        });
      }
      throw error(404, 'No encontrado');
    }

    throw error(404, 'No encontrado');
  } catch (err) {
    const estado = err.status || 500;
    if (estado >= 500) console.error(err);
    enviar(res, estado, { error: err.message, ...(err.extra || {}) });
  }
};
