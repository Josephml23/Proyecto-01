// Óptica Azul — panel de gerencia: acceso, carga de modelos con
// arrastrar y soltar, y gestión del catálogo (foto, ocultar, eliminar).
(function () {
  var NOMBRES_PUBLICO = { unisex: 'Unisex', mujer: 'Mujer', hombre: 'Hombre', infantil: 'Niños' };
  var categorias = [];
  var marcas = [];
  var MAX_LADO = 1200;

  var $ = function (sel, el) { return (el || document).querySelector(sel); };
  var vistaLogin = $('#vista-login');
  var vistaPanel = $('#vista-panel');
  var form = $('#form-modelo');
  var lista = $('#lista');
  var productos = [];
  var editando = null;
  var fotos = []; // { src } — URL ya guardada o data URL nueva; la primera es la principal
  var MAX_FOTOS = 8;
  var estadoFiltro = 'todos';

  // ---------- API ----------
  function api(url, opciones) {
    opciones = opciones || {};
    var init = { method: opciones.method || 'GET', headers: { Accept: 'application/json' }, credentials: 'same-origin' };
    if (opciones.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opciones.body);
    }
    return fetch(url, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (r.status === 401 && url.indexOf('/api/admin/') === 0) {
          mostrarLogin();
          throw new Error('Tu sesión terminó. Vuelve a entrar.');
        }
        if (r.status === 403 && data.debeCambiar) {
          mostrarCambio(true);
          throw new Error(data.error);
        }
        if (!r.ok) throw new Error((typeof data.error === 'string' ? data.error : null) || 'Algo salió mal (' + r.status + ')');
        return data;
      });
    });
  }

  // ---------- Avisos ----------
  function avisar(texto, tipo) {
    var el = document.createElement('p');
    el.className = 'aviso' + (tipo === 'error' ? ' aviso-error' : '');
    el.textContent = texto;
    $('#avisos').appendChild(el);
    setTimeout(function () { el.classList.add('saliendo'); }, 3200);
    setTimeout(function () { el.remove(); }, 3600);
  }

  // ---------- Acceso ----------
  var vistaClave = $('#vista-clave');

  function mostrarLogin() {
    vistaPanel.hidden = true;
    vistaClave.hidden = true;
    vistaLogin.hidden = false;
    $('#clave').focus();
  }

  function mostrarPanel() {
    vistaLogin.hidden = true;
    vistaClave.hidden = true;
    vistaPanel.hidden = false;
    cargarCategorias();
    cargarMarcas();
    cargarLista();
  }

  // La contraseña inicial se cambia obligatoriamente la primera vez
  function mostrarCambio(obligatorio) {
    vistaLogin.hidden = true;
    vistaPanel.hidden = true;
    vistaClave.hidden = false;
    $('#clave-nota').textContent = obligatorio
      ? 'Por seguridad, cambia la contraseña inicial antes de continuar.'
      : 'Escribe tu contraseña actual y la nueva.';
    $('#clave-cancelar').hidden = obligatorio;
    $('#clave-actual').focus();
  }

  function entrar(datos) {
    if (datos && datos.debeCambiar) mostrarCambio(true);
    else mostrarPanel();
  }

  $('#form-clave').addEventListener('submit', function (e) {
    e.preventDefault();
    var error = $('#clave-error');
    var actual = $('#clave-actual').value;
    var nueva = $('#clave-nueva').value;
    error.textContent = '';
    if (nueva !== $('#clave-repetir').value) { error.textContent = 'Las contraseñas nuevas no coinciden.'; return; }
    var boton = $('#form-clave button[type=submit]');
    boton.disabled = true;
    api('/api/admin/clave', { method: 'POST', body: { actual: actual, nueva: nueva } })
      .then(function () {
        $('#form-clave').reset();
        avisar('Contraseña actualizada.');
        mostrarPanel();
      })
      .catch(function (err) { error.textContent = err.message; })
      .finally(function () { boton.disabled = false; });
  });
  $('#clave-cancelar').addEventListener('click', mostrarPanel);
  $('#cambiar-clave').addEventListener('click', function () { mostrarCambio(false); });

  $('#form-login').addEventListener('submit', function (e) {
    e.preventDefault();
    var clave = $('#clave').value;
    var error = $('#login-error');
    error.textContent = '';
    if (!clave) { error.textContent = 'Escribe la contraseña.'; return; }
    var boton = e.submitter || $('#form-login button');
    boton.disabled = true;
    api('/api/login', { method: 'POST', body: { clave: clave } })
      .then(function (datos) { $('#clave').value = ''; entrar(datos); })
      .catch(function (err) { error.textContent = err.message; $('#clave').select(); })
      .finally(function () { boton.disabled = false; });
  });

  $('#salir').addEventListener('click', function () {
    api('/api/logout', { method: 'POST', body: {} }).finally(mostrarLogin);
  });

  // ---------- Fotos: arrastrar, soltar y previsualizar ----------
  function prepararImagen(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      return Promise.reject(new Error('Usa una foto JPG, PNG o WebP.'));
    }
    if (file.size > 20 * 1024 * 1024) {
      return Promise.reject(new Error('La foto pesa más de 20 MB.'));
    }
    // Se reduce en el navegador a 1200 px y JPG: sube rápido y WhatsApp
    // puede mostrarla como vista previa al consultar por el modelo.
    return createImageBitmap(file).then(function (bmp) {
      var k = Math.min(1, MAX_LADO / Math.max(bmp.width, bmp.height));
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * k);
      canvas.height = Math.round(bmp.height * k);
      var ctx = canvas.getContext('2d');
      // Fondo blanco: un PNG transparente no queda negro al pasar a JPG
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.82);
    });
  }

  // ---------- Galería del formulario ----------
  var fotosLista = $('#fotos-lista');
  var zonaAgregar = $('#zona-agregar');
  var fotosInput = $('#fotos-input');

  function pintarFotos() {
    fotosLista.textContent = '';
    fotos.forEach(function (f, i) {
      var li = document.createElement('li');
      li.className = 'foto-item' + (i === 0 ? ' principal' : '');
      var img = document.createElement('img');
      img.src = f.src;
      img.alt = 'Foto ' + (i + 1);
      li.appendChild(img);
      if (i === 0) {
        var marca = document.createElement('span');
        marca.className = 'foto-principal';
        marca.textContent = 'Principal';
        li.appendChild(marca);
      }
      var acciones = document.createElement('div');
      acciones.className = 'foto-acciones';
      if (i > 0) {
        var izq = boton('←', 'foto-btn');
        izq.setAttribute('aria-label', 'Mover la foto ' + (i + 1) + ' antes');
        izq.addEventListener('click', function () { mover(i, i - 1); });
        acciones.appendChild(izq);
      }
      if (i < fotos.length - 1) {
        var der = boton('→', 'foto-btn');
        der.setAttribute('aria-label', 'Mover la foto ' + (i + 1) + ' después');
        der.addEventListener('click', function () { mover(i, i + 1); });
        acciones.appendChild(der);
      }
      var quitar = boton('✕', 'foto-btn foto-quitar');
      quitar.setAttribute('aria-label', 'Quitar la foto ' + (i + 1));
      quitar.addEventListener('click', function () { fotos.splice(i, 1); pintarFotos(); });
      acciones.appendChild(quitar);
      li.appendChild(acciones);
      fotosLista.appendChild(li);
    });
    $('#fotos-cuenta').textContent = fotos.length + ' de ' + MAX_FOTOS + ' · la primera es la principal';
    zonaAgregar.hidden = fotos.length >= MAX_FOTOS;
  }

  function mover(de, a) {
    var f = fotos.splice(de, 1)[0];
    fotos.splice(a, 0, f);
    pintarFotos();
  }

  // ---------- Editor de recorte ----------
  var editorDialog = $('#editor-foto');
  var editorImg = $('#editor-img');
  var editorVisor = $('#editor-visor');
  var editorZoom = $('#editor-zoom');
  var editorResolve = null;
  var editorState = { scale: 1, x: 0, y: 0, imgW: 0, imgH: 0, boxW: 0, boxH: 0, baseScale: 1 };
  var dragState = null;

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  function editorLimitar() {
    var s = editorState;
    var w = s.imgW * s.scale;
    var h = s.imgH * s.scale;
    s.x = clamp(s.x, s.boxW - w, 0);
    s.y = clamp(s.y, s.boxH - h, 0);
  }

  function editorAplicar() {
    var s = editorState;
    editorImg.style.transform = 'translate(' + s.x + 'px,' + s.y + 'px) scale(' + s.scale + ')';
  }

  function abrirEditor(bmp) {
    return new Promise(function (resolve) {
      editorResolve = resolve;
      var visorRect = editorVisor.getBoundingClientRect();
      var boxW = visorRect.width || 400;
      var boxH = visorRect.height || 500;
      var fitScale = Math.max(boxW / bmp.width, boxH / bmp.height);
      editorImg.src = '';
      var c = document.createElement('canvas');
      c.width = bmp.width; c.height = bmp.height;
      var cx = c.getContext('2d');
      cx.fillStyle = '#fff';
      cx.fillRect(0, 0, c.width, c.height);
      cx.drawImage(bmp, 0, 0);
      editorImg.src = c.toDataURL('image/jpeg', 0.92);
      editorImg.style.width = bmp.width + 'px';
      editorImg.style.height = bmp.height + 'px';
      editorState = {
        scale: fitScale, x: (boxW - bmp.width * fitScale) / 2, y: (boxH - bmp.height * fitScale) / 2,
        imgW: bmp.width, imgH: bmp.height, boxW: boxW, boxH: boxH, baseScale: fitScale
      };
      editorZoom.min = 100;
      editorZoom.max = 300;
      editorZoom.value = 100;
      editorAplicar();
      editorDialog.showModal();
      requestAnimationFrame(function () {
        var rect = editorVisor.getBoundingClientRect();
        if (rect.width !== boxW || rect.height !== boxH) {
          boxW = rect.width; boxH = rect.height;
          editorState.boxW = boxW; editorState.boxH = boxH;
          editorState.x = (boxW - bmp.width * fitScale) / 2;
          editorState.y = (boxH - bmp.height * fitScale) / 2;
          editorLimitar();
          editorAplicar();
        }
      });
    });
  }

  editorZoom.addEventListener('input', function () {
    var s = editorState;
    var pct = parseInt(editorZoom.value, 10) / 100;
    var maxScale = s.baseScale * 3;
    var newScale = s.baseScale + (maxScale - s.baseScale) * (pct - 1) / 2;
    var cx = s.boxW / 2;
    var cy = s.boxH / 2;
    s.x = cx - (cx - s.x) * (newScale / s.scale);
    s.y = cy - (cy - s.y) * (newScale / s.scale);
    s.scale = newScale;
    editorLimitar();
    editorAplicar();
  });

  editorVisor.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    editorVisor.setPointerCapture(e.pointerId);
    dragState = { startX: e.clientX, startY: e.clientY, origX: editorState.x, origY: editorState.y };
  });
  editorVisor.addEventListener('pointermove', function (e) {
    if (!dragState) return;
    editorState.x = dragState.origX + (e.clientX - dragState.startX);
    editorState.y = dragState.origY + (e.clientY - dragState.startY);
    editorLimitar();
    editorAplicar();
  });
  editorVisor.addEventListener('pointerup', function () { dragState = null; });
  editorVisor.addEventListener('pointercancel', function () { dragState = null; });

  editorVisor.addEventListener('wheel', function (e) {
    e.preventDefault();
    var s = editorState;
    var delta = e.deltaY > 0 ? 0.95 : 1.05;
    var newScale = clamp(s.scale * delta, s.baseScale, s.baseScale * 3);
    s.x = e.offsetX - (e.offsetX - s.x) * (newScale / s.scale);
    s.y = e.offsetY - (e.offsetY - s.y) * (newScale / s.scale);
    s.scale = newScale;
    editorLimitar();
    editorAplicar();
    var pct = 100 + ((s.scale - s.baseScale) / (s.baseScale * 3 - s.baseScale)) * 200;
    editorZoom.value = Math.round(clamp(pct, 100, 300));
  }, { passive: false });

  function editorExportar() {
    var s = editorState;
    var outW = Math.min(MAX_LADO, Math.round(s.boxW));
    var outH = Math.min(MAX_LADO, Math.round(s.boxH));
    var ratio = outW / s.boxW;
    var c = document.createElement('canvas');
    c.width = outW; c.height = outH;
    var cx = c.getContext('2d');
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, outW, outH);
    var sx = -s.x / s.scale;
    var sy = -s.y / s.scale;
    var sw = s.boxW / s.scale;
    var sh = s.boxH / s.scale;
    cx.drawImage(editorImg, sx, sy, sw, sh, 0, 0, outW, outH);
    return c.toDataURL('image/jpeg', 0.82);
  }

  $('#editor-aceptar').addEventListener('click', function () {
    var url = editorExportar();
    editorDialog.close();
    if (editorResolve) { editorResolve(url); editorResolve = null; }
  });
  $('#editor-cancelar').addEventListener('click', function () {
    editorDialog.close();
    if (editorResolve) { editorResolve(null); editorResolve = null; }
  });
  editorDialog.addEventListener('cancel', function () {
    if (editorResolve) { editorResolve(null); editorResolve = null; }
  });

  function agregarArchivos(lista) {
    var archivos = Array.prototype.slice.call(lista || []);
    var libres = MAX_FOTOS - fotos.length;
    if (!archivos.length) return;
    if (archivos.length > libres) avisar('Solo caben ' + MAX_FOTOS + ' fotos por modelo; se agregan las primeras ' + libres + '.', 'error');
    archivos = archivos.slice(0, libres);
    zonaAgregar.classList.add('cargando');
    var chain = Promise.resolve();
    archivos.forEach(function (file) {
      chain = chain.then(function () {
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { avisar('Usa una foto JPG, PNG o WebP.', 'error'); return; }
        if (file.size > 20 * 1024 * 1024) { avisar('La foto pesa más de 20 MB.', 'error'); return; }
        return createImageBitmap(file).then(function (bmp) {
          return abrirEditor(bmp).then(function (url) {
            if (url) { fotos.push({ src: url }); pintarFotos(); }
          });
        });
      });
    });
    chain.finally(function () { zonaAgregar.classList.remove('cargando'); });
  }

  fotosInput.addEventListener('change', function () {
    agregarArchivos(fotosInput.files);
    fotosInput.value = '';
  });
  ['dragenter', 'dragover'].forEach(function (ev) {
    zonaAgregar.addEventListener(ev, function (e) { e.preventDefault(); zonaAgregar.classList.add('arrastrando'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    zonaAgregar.addEventListener(ev, function (e) { e.preventDefault(); zonaAgregar.classList.remove('arrastrando'); });
  });
  zonaAgregar.addEventListener('drop', function (e) { agregarArchivos(e.dataTransfer.files); });

  // Evita que una foto soltada fuera de la zona abra el archivo en la pestaña
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  // ---------- Formulario ----------
  var desc = form.elements.descripcion;
  desc.addEventListener('input', function () { $('#cuenta-desc').textContent = desc.value.length + ' / 400'; });

  function limpiarFormulario() {
    form.reset();
    editando = null;
    fotos = [];
    pintarFotos();
    $('#cuenta-desc').textContent = '0 / 400';
    $('#titulo-form').textContent = 'Nuevo modelo';
    $('#form-nota').textContent = 'Completa los datos y sube al menos una foto. Aparecerá en «Nuevos Ingresos» al publicar.';
    $('#guardar').textContent = 'Publicar modelo';
    $('#cancelar-edicion').hidden = true;
    $('#form-error').textContent = '';
  }

  function editar(p) {
    limpiarFormulario();
    editando = p;
    form.elements.nombre.value = p.nombre;
    var marcaMatch = marcas.find(function (m) { return m.nombre === p.marca; });
    form.elements.marca.value = marcaMatch ? marcaMatch.id : '';
    form.elements.categoria.value = p.categoria || '';
    form.elements.publico.value = p.publico || 'unisex';
    form.elements.descripcion.value = p.descripcion || '';
    form.elements.visible.checked = p.visible;
    desc.dispatchEvent(new Event('input'));
    fotos = p.imagenes.map(function (u) { return { src: u }; });
    pintarFotos();
    $('#titulo-form').textContent = 'Editar «' + p.nombre + '»';
    $('#form-nota').textContent = 'Cambia lo que necesites: puedes agregar, quitar u ordenar las fotos.';
    $('#guardar').textContent = 'Guardar cambios';
    $('#cancelar-edicion').hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    form.elements.nombre.focus({ preventScroll: true });
  }

  $('#cancelar-edicion').addEventListener('click', limpiarFormulario);

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var error = $('#form-error');
    error.textContent = '';
    var el = form.elements;
    var marcaSel = marcas.find(function (m) { return m.id === el.marca.value; });
    var datos = {
      nombre: el.nombre.value.trim(),
      marca: marcaSel ? marcaSel.nombre : '',
      categoria: el.categoria.value,
      publico: el.publico.value,
      descripcion: el.descripcion.value.trim(),
      visible: el.visible.checked,
    };
    var falta = !datos.nombre ? el.nombre : !datos.marca ? el.marca : !datos.categoria ? el.categoria : null;
    if (falta) {
      error.textContent = 'Completa el nombre, la marca y la categoría.';
      falta.focus();
      return;
    }
    if (!fotos.length) {
      error.textContent = 'Sube al menos una foto del modelo.';
      return;
    }
    datos.fotos = fotos.map(function (f) { return f.src; });

    var boton = $('#guardar');
    boton.disabled = true;
    boton.textContent = 'Guardando…';
    var peticion = editando
      ? api('/api/admin/productos/' + editando.id, { method: 'PATCH', body: datos })
      : api('/api/admin/productos', { method: 'POST', body: datos });
    var eraEdicion = Boolean(editando);
    peticion
      .then(function (p) {
        avisar(eraEdicion ? 'Cambios guardados en «' + p.nombre + '».' : '«' + p.nombre + '» ya está en el catálogo.');
        limpiarFormulario();
        return cargarLista(p.id);
      })
      .catch(function (err) {
        error.textContent = (err && err.message) ? err.message : String(err);
        boton.textContent = eraEdicion ? 'Guardar cambios' : 'Publicar modelo';
      })
      .finally(function () { boton.disabled = false; });
  });

  // ---------- Lista del catálogo ----------
  function cargarLista(resaltar) {
    return api('/api/admin/productos')
      .then(function (data) {
        productos = data;
        pintarLista(resaltar);
      })
      .catch(function (err) { avisar(err.message, 'error'); });
  }

  function boton(texto, clase) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = clase || 'accion';
    b.textContent = texto;
    return b;
  }

  function fila(p) {
    var li = document.createElement('li');
    li.className = 'admin-fila' + (p.visible ? '' : ' oculto');
    li.dataset.id = p.id;

    var img = document.createElement('img');
    img.src = p.imagenes[0];
    img.alt = '';
    img.width = 72;
    img.height = 90;
    img.loading = 'lazy';
    li.appendChild(img);

    var info = document.createElement('div');
    info.className = 'admin-fila-info';
    var nombre = document.createElement('p');
    nombre.className = 'admin-fila-nombre';
    nombre.textContent = p.nombre;
    var meta = document.createElement('p');
    meta.className = 'admin-fila-meta';
    var catObj = categorias.find(function (c) { return c.id === p.categoria; });
    meta.textContent = [p.marca, catObj ? catObj.nombre : p.categoria, NOMBRES_PUBLICO[p.publico], p.imagenes.length + (p.imagenes.length === 1 ? ' foto' : ' fotos')].filter(Boolean).join(' · ');
    info.append(nombre, meta);
    li.appendChild(info);

    var acciones = document.createElement('div');
    acciones.className = 'admin-fila-acciones';

    var estado = boton(p.visible ? 'Visible' : 'Oculto', 'estado');
    estado.setAttribute('aria-pressed', String(p.visible));
    estado.setAttribute('aria-label', (p.visible ? 'Visible en el catálogo. Ocultar ' : 'Oculto. Mostrar ') + p.nombre);
    estado.addEventListener('click', function () {
      estado.disabled = true;
      api('/api/admin/productos/' + p.id, { method: 'PATCH', body: { visible: !p.visible } })
        .then(function (act) {
          avisar(act.visible ? '«' + act.nombre + '» vuelve a verse en el catálogo.' : '«' + act.nombre + '» quedó oculto (agotado).');
          return cargarLista();
        })
        .catch(function (err) { avisar(err.message, 'error'); estado.disabled = false; });
    });

    var cambiar = boton('Cambiar foto');
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.hidden = true;
    cambiar.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      var file = input.files[0];
      if (!file) return;
      cambiar.disabled = true;
      cambiar.textContent = 'Subiendo…';
      prepararImagen(file)
        .then(function (url) { return api('/api/admin/productos/' + p.id, { method: 'PATCH', body: { fotos: [url].concat(p.imagenes.slice(1)) } }); })
        .then(function () { avisar('Foto de «' + p.nombre + '» actualizada.'); return cargarLista(p.id); })
        .catch(function (err) {
          avisar(err.message, 'error');
          cambiar.disabled = false;
          cambiar.textContent = 'Cambiar foto';
        });
    });

    var editarBtn = boton('Editar');
    editarBtn.addEventListener('click', function () { editar(p); });

    var eliminar = boton('Eliminar', 'accion accion-peligro');
    eliminar.addEventListener('click', function () { confirmarEliminar(p); });

    acciones.append(estado, editarBtn, cambiar, eliminar, input);
    li.appendChild(acciones);
    return li;
  }

  function pintarLista(resaltar) {
    var q = $('#buscar').value.trim().toLowerCase();
    var visibles = productos.filter(function (p) { return p.visible; }).length;
    var filtrados = productos.filter(function (p) {
      if (estadoFiltro === 'visible' && !p.visible) return false;
      if (estadoFiltro === 'oculto' && p.visible) return false;
      return !q || (p.nombre + ' ' + p.marca).toLowerCase().indexOf(q) !== -1;
    });
    $('#lista-cuenta').textContent = productos.length + ' modelos · ' + visibles + ' visibles · ' + (productos.length - visibles) + ' ocultos';
    lista.textContent = '';
    if (!filtrados.length) {
      var vacio = document.createElement('li');
      vacio.className = 'admin-vacio';
      vacio.textContent = productos.length ? 'Ningún modelo coincide con la búsqueda.' : 'Todavía no hay modelos. Carga el primero con el formulario.';
      lista.appendChild(vacio);
      return;
    }
    filtrados.forEach(function (p) {
      var li = fila(p);
      if (p.id === resaltar) li.classList.add('recien');
      lista.appendChild(li);
    });
  }

  $('#buscar').addEventListener('input', function () { pintarLista(); });
  document.querySelectorAll('[data-estado]').forEach(function (b) {
    b.addEventListener('click', function () {
      estadoFiltro = b.getAttribute('data-estado');
      document.querySelectorAll('[data-estado]').forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      pintarLista();
    });
  });

  // ---------- Eliminar con confirmación ----------
  var dialogo = $('#confirmar');
  function confirmarEliminar(p) {
    $('#confirmar-texto').textContent = '«' + p.nombre + '» de ' + p.marca + ' se borrará del catálogo junto con sus fotos. Si solo se agotó por un tiempo, mejor ocúltalo.';
    dialogo.returnValue = '';
    dialogo.showModal();
    dialogo.addEventListener('close', function alCerrar() {
      dialogo.removeEventListener('close', alCerrar);
      if (dialogo.returnValue !== 'si') return;
      api('/api/admin/productos/' + p.id, { method: 'DELETE' })
        .then(function () {
          avisar('«' + p.nombre + '» se eliminó.');
          if (editando && editando.id === p.id) limpiarFormulario();
          return cargarLista();
        })
        .catch(function (err) { avisar(err.message, 'error'); });
    });
  }

  // ---------- Categorías ----------
  function llenarSelect(sel, items, placeholder) {
    var val = sel.value;
    sel.textContent = '';
    var opt = document.createElement('option');
    opt.value = '';
    opt.textContent = placeholder || 'Elige una';
    sel.appendChild(opt);
    items.forEach(function (item) {
      var o = document.createElement('option');
      o.value = item.id;
      o.textContent = item.nombre;
      sel.appendChild(o);
    });
    sel.value = val;
  }

  function cargarCategorias() {
    return api('/api/admin/categorias').then(function (data) {
      categorias = data;
      llenarSelect(form.elements.categoria, categorias, 'Elige una');
      pintarMiniLista('cats', categorias, '/api/admin/categorias/', cargarCategorias);
    });
  }

  function cargarMarcas() {
    return api('/api/admin/marcas').then(function (data) {
      marcas = data;
      llenarSelect(form.elements.marca, marcas, 'Elige una');
      pintarMiniLista('marcas', marcas, '/api/admin/marcas/', cargarMarcas);
    });
  }

  function pintarMiniLista(tipo, items, urlBase, recargar) {
    var ul = $('#lista-' + tipo);
    ul.textContent = '';
    if (!items.length) {
      var vacio = document.createElement('li');
      vacio.className = 'admin-mini-vacio';
      vacio.textContent = 'No hay ninguna todavía.';
      ul.appendChild(vacio);
      return;
    }
    items.forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'admin-mini-fila';
      var span = document.createElement('span');
      span.textContent = item.nombre;
      li.appendChild(span);
      var acciones = document.createElement('div');
      acciones.className = 'admin-mini-acciones';
      var editarBtn = boton('Editar', 'accion accion-sm');
      editarBtn.addEventListener('click', function () {
        var nuevo = prompt('Nuevo nombre:', item.nombre);
        if (nuevo && nuevo.trim() && nuevo.trim() !== item.nombre) {
          api(urlBase + item.id, { method: 'PATCH', body: { nombre: nuevo.trim() } })
            .then(function () { avisar('Nombre actualizado.'); recargar(); if (productos.length) cargarLista(); })
            .catch(function (err) { avisar(err.message, 'error'); });
        }
      });
      var eliminarBtn = boton('Eliminar', 'accion accion-peligro accion-sm');
      eliminarBtn.addEventListener('click', function () {
        if (!confirm('¿Eliminar «' + item.nombre + '»?')) return;
        api(urlBase + item.id, { method: 'DELETE' })
          .then(function () { avisar('«' + item.nombre + '» eliminada.'); recargar(); })
          .catch(function (err) { avisar(err.message, 'error'); });
      });
      acciones.append(editarBtn, eliminarBtn);
      li.appendChild(acciones);
      ul.appendChild(li);
    });
  }

  $('#form-cat').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('#cat-nombre');
    var nombre = input.value.trim();
    if (!nombre) return;
    api('/api/admin/categorias', { method: 'POST', body: { nombre: nombre } })
      .then(function () { input.value = ''; avisar('Categoría agregada.'); cargarCategorias(); })
      .catch(function (err) { avisar(err.message, 'error'); });
  });

  $('#form-marca').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('#marca-nombre');
    var nombre = input.value.trim();
    if (!nombre) return;
    api('/api/admin/marcas', { method: 'POST', body: { nombre: nombre } })
      .then(function () { input.value = ''; avisar('Marca agregada.'); cargarMarcas(); })
      .catch(function (err) { avisar(err.message, 'error'); });
  });

  // ---------- Inicio ----------
  api('/api/admin/sesion').then(entrar).catch(mostrarLogin);
})();
