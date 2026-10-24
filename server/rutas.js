// API de Óptica Azul: catálogo público, panel de gerencia (rol admin)
// y panel del programador (rol dev).

const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const cfg = require('./config');
const { productos, sesiones, credenciales, tamanoBase } = require('./db');
const seg = require('./seguridad');
const mon = require('./monitoreo');
const { enviar, crearCache, enviarCache } = require('./web');

const catalogo = crearCache();

function error(estado, mensaje, extra) {
  return Object.assign(new Error(mensaje), { status: estado, extra });
}

function leerJson(req, max = cfg.MAX_BODY) {
  return new Promise((resolve, reject) => {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
      return reject(error(415, 'Se esperaba JSON'));
    }
    let tam = 0;
    const partes = [];
    req.on('data', (c) => {
      tam += c.length;
      if (tam > max) {
        reject(error(413, 'La solicitud pesa demasiado'));
        req.destroy();
      } else partes.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(partes).toString('utf8') || '{}')); }
      catch { reject(error(400, 'JSON inválido')); }
    });
    req.on('error', reject);
  });
}

function texto(valor, campo, max, requerido = true) {
  const v = typeof valor === 'string' ? valor.trim() : '';
  if (requerido && !v) throw error(400, `Falta ${campo}`);
  if (v.length > max) throw error(400, `${campo} es demasiado largo`);
  return v;
}

// ---------- fotos ----------
async function guardarFoto(dataUrl, id) {
  const r = seg.validarImagen(dataUrl);
  if (r.error) throw error(400, r.error);
  const nombre = `${id}-${crypto.randomBytes(4).toString('hex')}${r.ext}`;
  await fsp.writeFile(path.join(cfg.UPLOADS, nombre), r.buf);
  return `/uploads/${nombre}`;
}

async function borrarFoto(url) {
  if (typeof url !== 'string' || !url.startsWith('/uploads/')) return;
  await fsp.unlink(path.join(cfg.UPLOADS, path.basename(url))).catch(() => {});
}

function listaFotos(body) {
  const fotos = Array.isArray(body.fotos) ? body.fotos : [body.foto1, body.foto2];
  const limpias = fotos.filter((f) => typeof f === 'string' && f);
  if (limpias.length > cfg.MAX_FOTOS) throw error(400, `Máximo ${cfg.MAX_FOTOS} fotos por modelo`);
  return limpias;
}

// ---------- acceso (compartido por gerencia y programador) ----------
async function iniciarSesion(req, res, rol, ip) {
  const minutos = seg.login.bloqueado(ip, rol);
  if (minutos) throw error(429, `Demasiados intentos. Espera ${minutos} minuto${minutos === 1 ? '' : 's'}.`);
  const body = await leerJson(req, 4096);
  const r = seg.verificarClave(rol, body.clave);
  if (!r.existe) throw error(503, 'Aún no hay contraseña. Ejecuta: npm run clave');
  if (!r.ok) {
    const bloquea = seg.login.fallo(ip, rol);
    mon.registrar({ tipo: 'acceso', nivel: 'aviso', mensaje: `Contraseña incorrecta (${rol})`, ip: seg.ipAnonima(ip), rol });
    if (bloquea) {
      mon.registrar({ tipo: 'acceso', nivel: 'error', mensaje: `Acceso bloqueado 15 min por intentos fallidos (${rol})`, ip: seg.ipAnonima(ip), rol });
      mon.alertar('Intentos de acceso bloqueados', `5 contraseñas incorrectas seguidas en el panel ${rol === 'admin' ? 'de gerencia' : 'del programador'} desde ${seg.ipAnonima(ip)}.`, { clave: `bloqueo:${rol}` });
    }
    throw error(401, 'Contraseña incorrecta');
  }
  seg.login.exito(ip, rol);
  const s = seg.abrirSesion(rol, req);
  mon.registrar({ tipo: 'acceso', mensaje: `Inicio de sesión (${rol})`, ip: seg.ipAnonima(ip), rol });
  return enviar(res, req, 200, { ok: true, debeCambiar: r.debeCambiar }, { 'Set-Cookie': s.cookie });
}

async function cambiarClave(req, res, rol, sesion, ip) {
  const body = await leerJson(req, 4096);
  if (!seg.verificarClave(rol, body.actual).ok) throw error(400, 'La contraseña actual no es correcta.');
  const problema = seg.validarNuevaClave(body.nueva);
  if (problema) throw error(400, problema);
  if (body.nueva === body.actual) throw error(400, 'La nueva contraseña debe ser distinta de la actual.');
  seg.guardarClave(rol, body.nueva, false);
  sesiones.cerrarOtras(rol, sesion.token);
  mon.registrar({ tipo: 'acceso', mensaje: `Contraseña cambiada (${rol})`, ip: seg.ipAnonima(ip), rol });
  return enviar(res, req, 200, { ok: true });
}

// ---------- rutas ----------
async function api(req, res, url, ip) {
  const { pathname } = url;
  const m = req.method;

  // Público
  if (pathname === '/api/productos' && (m === 'GET' || m === 'HEAD')) {
    return enviarCache(res, req, catalogo.obtener(() => productos.listar('publico')), 'no-cache');
  }

  if (pathname === '/api/errores' && m === 'POST') {
    const d = await leerJson(req, 16 * 1024);
    const limpio = (v, n) => (typeof v === 'string' ? v.slice(0, n) : typeof v === 'number' ? v : undefined);
    if (!d || typeof d.mensaje !== 'string') throw error(400, 'Reporte no válido');
    mon.errorCliente({
      mensaje: limpio(d.mensaje, 500), fuente: limpio(d.fuente, 300), linea: limpio(d.linea), columna: limpio(d.columna),
      pila: limpio(d.pila, 4000), url: limpio(d.url, 300), agente: String(req.headers['user-agent'] || '').slice(0, 200),
    }, seg.ipAnonima(ip));
    return enviar(res, req, 204, '');
  }

  // ----- Gerencia -----
  if (pathname === '/api/login' && m === 'POST') return iniciarSesion(req, res, 'admin', ip);
  if (pathname === '/api/logout' && m === 'POST') {
    return enviar(res, req, 200, { ok: true }, { 'Set-Cookie': seg.cerrarSesion(req, 'admin') });
  }

  if (pathname.startsWith('/api/admin/')) {
    const sesion = seg.sesionDe(req, 'admin');
    if (!sesion) throw error(401, 'Inicia sesión');
    const debeCambiar = Boolean(credenciales.obtener('admin')?.debe_cambiar);

    if (pathname === '/api/admin/sesion' && m === 'GET') return enviar(res, req, 200, { ok: true, debeCambiar });
    if (pathname === '/api/admin/clave' && m === 'POST') return cambiarClave(req, res, 'admin', sesion, ip);
    if (debeCambiar) throw error(403, 'Cambia la contraseña inicial para continuar.', { debeCambiar: true });

    if (pathname === '/api/admin/productos' && m === 'GET') return enviar(res, req, 200, productos.listar('admin'));

    if (pathname === '/api/admin/productos' && m === 'POST') {
      const body = await leerJson(req);
      const id = crypto.randomUUID().slice(0, 8);
      const nuevo = {
        id,
        nombre: texto(body.nombre, 'el nombre del modelo', 80),
        marca: texto(body.marca, 'la marca', 60),
        categoria: cfg.CATEGORIAS.includes(body.categoria) ? body.categoria : null,
        publico: cfg.PUBLICOS.includes(body.publico) ? body.publico : 'unisex',
        descripcion: texto(body.descripcion, 'la descripción', 400, false),
        visible: body.visible !== false,
        imagenes: [],
        creado: new Date().toISOString(),
      };
      if (!nuevo.categoria) throw error(400, 'Elige una categoría');
      const fotos = listaFotos(body);
      if (!fotos.length) throw error(400, 'Sube al menos la foto principal');
      for (const f of fotos) nuevo.imagenes.push(await guardarFoto(f, id));
      const creado = productos.crear('admin', nuevo);
      catalogo.invalidar();
      mon.registrar({ tipo: 'admin', mensaje: `Modelo creado: ${creado.nombre}`, ip: seg.ipAnonima(ip), rol: 'admin', detalle: { id, fotos: creado.imagenes.length } });
      return enviar(res, req, 201, creado);
    }

    const pm = /^\/api\/admin\/productos\/([a-z0-9-]{1,40})$/.exec(pathname);
    if (pm) {
      const item = productos.obtener('admin', pm[1]);
      if (!item) throw error(404, 'Ese modelo ya no existe');

      if (m === 'DELETE') {
        await Promise.all(item.imagenes.map(borrarFoto));
        productos.borrar('admin', item.id);
        catalogo.invalidar();
        mon.registrar({ tipo: 'admin', mensaje: `Modelo eliminado: ${item.nombre}`, ip: seg.ipAnonima(ip), rol: 'admin', detalle: { id: item.id } });
        return enviar(res, req, 200, { ok: true });
      }

      if (m === 'PATCH') {
        const body = await leerJson(req);
        const cambios = [];
        if ('nombre' in body) { item.nombre = texto(body.nombre, 'el nombre del modelo', 80); cambios.push('nombre'); }
        if ('marca' in body) { item.marca = texto(body.marca, 'la marca', 60); cambios.push('marca'); }
        if ('descripcion' in body) { item.descripcion = texto(body.descripcion, 'la descripción', 400, false); cambios.push('descripción'); }
        if ('categoria' in body) {
          if (!cfg.CATEGORIAS.includes(body.categoria)) throw error(400, 'Categoría no válida');
          item.categoria = body.categoria;
          cambios.push('categoría');
        }
        if ('publico' in body && cfg.PUBLICOS.includes(body.publico)) { item.publico = body.publico; cambios.push('público'); }
        if ('visible' in body) { item.visible = Boolean(body.visible); cambios.push(item.visible ? 'visible' : 'oculto'); }
        if (Array.isArray(body.fotos)) {
          const fotos = listaFotos(body);
          if (!fotos.length) throw error(400, 'El modelo necesita al menos una foto');
          const nuevas = [];
          for (const f of fotos) {
            if (f.startsWith('data:')) nuevas.push(await guardarFoto(f, item.id));
            else if (item.imagenes.includes(f)) nuevas.push(f);
            else throw error(400, 'Una de las fotos ya no existe. Recarga el panel.');
          }
          await Promise.all(item.imagenes.filter((u) => !nuevas.includes(u)).map(borrarFoto));
          item.imagenes = nuevas;
          cambios.push('fotos');
        }
        const guardado = productos.guardar('admin', item);
        catalogo.invalidar();
        mon.registrar({ tipo: 'admin', mensaje: `Modelo editado: ${guardado.nombre}`, ip: seg.ipAnonima(ip), rol: 'admin', detalle: { id: item.id, cambios } });
        return enviar(res, req, 200, guardado);
      }
    }
    throw error(404, 'No encontrado');
  }

  // ----- Programador -----
  if (pathname === '/api/dev/login' && m === 'POST') return iniciarSesion(req, res, 'dev', ip);
  if (pathname === '/api/dev/logout' && m === 'POST') {
    return enviar(res, req, 200, { ok: true }, { 'Set-Cookie': seg.cerrarSesion(req, 'dev') });
  }
  if (pathname.startsWith('/api/dev/')) {
    const sesion = seg.sesionDe(req, 'dev');
    if (!sesion) throw error(401, 'Inicia sesión');
    const debeCambiar = Boolean(credenciales.obtener('dev')?.debe_cambiar);

    if (pathname === '/api/dev/sesion' && m === 'GET') return enviar(res, req, 200, { ok: true, debeCambiar });
    if (pathname === '/api/dev/clave' && m === 'POST') return cambiarClave(req, res, 'dev', sesion, ip);
    if (debeCambiar) throw error(403, 'Cambia la contraseña inicial para continuar.', { debeCambiar: true });

    if (pathname === '/api/dev/resumen' && m === 'GET') {
      const ahora = Date.now();
      let fotos = { n: 0, bytes: 0 };
      try {
        const lista = await fsp.readdir(cfg.UPLOADS);
        for (const f of lista) fotos = { n: fotos.n + 1, bytes: fotos.bytes + (await fsp.stat(path.join(cfg.UPLOADS, f))).size };
      } catch {}
      const mem = process.memoryUsage();
      return enviar(res, req, 200, {
        servidor: {
          version: cfg.VERSION, entorno: cfg.ENTORNO, node: process.version, host: os.hostname(),
          activoDesde: mon.INICIO, memoriaMB: Math.round(mem.rss / 1048576), heapMB: Math.round(mem.heapUsed / 1048576),
          carga: os.loadavg()[0], web: path.basename(cfg.WEB_DIR),
        },
        datos: { baseBytes: tamanoBase(), fotos, productos: productos.contar(), sesiones: sesiones.activas() },
        monitoreo: { sentry: mon.sentryActivo(), alertas: mon.ntfyActivo(), retencionDias: cfg.RETENCION_DIAS },
        ultimaHora: mon.resumen(ahora - 3600 * 1000),
        ultimoDia: mon.resumen(ahora - 86400 * 1000),
        serie: mon.seriePorHora(ahora - 86400 * 1000),
        estaticosServidos: mon.contadorEstaticos.n,
      });
    }

    if (pathname === '/api/dev/eventos' && m === 'GET') {
      const p = url.searchParams;
      return enviar(res, req, 200, mon.listarEventos({
        tipo: p.get('tipo') || '', nivel: p.get('nivel') || '', q: (p.get('q') || '').slice(0, 100),
        antes: p.get('antes'), limite: p.get('limite'),
      }));
    }

    if (pathname === '/api/dev/errores' && m === 'GET') {
      const dias = Math.min(30, Math.max(1, Number(url.searchParams.get('dias')) || 7));
      return enviar(res, req, 200, mon.erroresAgrupados(Date.now() - dias * 86400000));
    }

    if (pathname === '/api/dev/prueba-alerta' && m === 'POST') {
      const enviada = mon.alertar('Prueba de alerta', 'Si te llegó este aviso, las alertas funcionan.', { clave: `prueba:${Date.now()}`, prioridad: 'default' });
      return enviar(res, req, 200, { ok: true, enviada });
    }
    if (pathname === '/api/dev/prueba-error' && m === 'POST') {
      throw new Error('Error de prueba lanzado desde el panel del programador');
    }
    throw error(404, 'No encontrado');
  }

  throw error(404, 'No encontrado');
}

module.exports = { api, catalogo };
