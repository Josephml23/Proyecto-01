// Panel del programador: estado del sitio, métricas, fallas y registro.
(function () {
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var periodo = 'dia';
  var ultimoResumen = null;
  var ultimoId = null;
  var temporizador = null;

  var TIPOS = {
    solicitud: 'Solicitud', error: 'Error servidor', cliente: 'Error navegador', acceso: 'Acceso',
    admin: 'Panel gerencia', limite: 'Bloqueo', sistema: 'Sistema',
  };

  function api(url, opciones) {
    opciones = opciones || {};
    var init = { method: opciones.method || 'GET', headers: { Accept: 'application/json' }, credentials: 'same-origin' };
    if (opciones.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opciones.body);
    }
    return fetch(url, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (r.status === 401 && url.indexOf('/api/dev/') === 0 && url !== '/api/dev/login') {
          mostrar('login');
          throw new Error('Tu sesión terminó. Vuelve a entrar.');
        }
        if (r.status === 403 && data.debeCambiar) {
          mostrarCambio(true);
          throw new Error(data.error);
        }
        if (!r.ok) throw new Error(data.error || 'Algo salió mal (' + r.status + ')');
        return data;
      });
    });
  }

  function avisar(texto, tipo) {
    var el = document.createElement('p');
    el.className = 'aviso' + (tipo === 'error' ? ' aviso-error' : '');
    el.textContent = texto;
    $('#avisos').appendChild(el);
    setTimeout(function () { el.classList.add('saliendo'); }, 3200);
    setTimeout(function () { el.remove(); }, 3600);
  }

  function crear(tag, clase, texto) {
    var el = document.createElement(tag);
    if (clase) el.className = clase;
    if (texto != null) el.textContent = texto;
    return el;
  }

  // ---------- vistas ----------
  function mostrar(vista) {
    ['login', 'clave', 'panel'].forEach(function (v) { $('#vista-' + v).hidden = v !== vista; });
    clearInterval(temporizador);
    if (vista === 'login') $('#clave').focus();
    if (vista === 'panel') {
      cargarTodo();
      programar();
    }
  }

  function mostrarCambio(obligatorio) {
    mostrar('clave');
    $('#clave-nota').textContent = obligatorio
      ? 'Por seguridad, cambia la contraseña inicial antes de continuar.'
      : 'Escribe tu contraseña actual y la nueva.';
    $('#clave-cancelar').hidden = obligatorio;
    $('#clave-actual').focus();
  }

  function entrar(d) {
    if (d && d.debeCambiar) mostrarCambio(true);
    else mostrar('panel');
  }

  $('#form-login').addEventListener('submit', function (e) {
    e.preventDefault();
    var error = $('#login-error');
    error.textContent = '';
    api('/api/dev/login', { method: 'POST', body: { clave: $('#clave').value } })
      .then(function (d) { $('#clave').value = ''; entrar(d); })
      .catch(function (err) { error.textContent = err.message; });
  });

  $('#form-clave').addEventListener('submit', function (e) {
    e.preventDefault();
    var error = $('#clave-error');
    error.textContent = '';
    if ($('#clave-nueva').value !== $('#clave-repetir').value) { error.textContent = 'Las contraseñas nuevas no coinciden.'; return; }
    api('/api/dev/clave', { method: 'POST', body: { actual: $('#clave-actual').value, nueva: $('#clave-nueva').value } })
      .then(function () { $('#form-clave').reset(); avisar('Contraseña actualizada.'); mostrar('panel'); })
      .catch(function (err) { error.textContent = err.message; });
  });
  $('#clave-cancelar').addEventListener('click', function () { mostrar('panel'); });
  $('#cambiar-clave').addEventListener('click', function () { mostrarCambio(false); });
  $('#salir').addEventListener('click', function () {
    api('/api/dev/logout', { method: 'POST', body: {} }).finally(function () { mostrar('login'); });
  });

  // ---------- formato ----------
  function hora(ts) {
    return new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(ts));
  }
  function bytes(n) {
    if (n > 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.round(n / 1024) + ' KB';
  }
  function duracion(ms) {
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60);
    return (d ? d + ' d ' : '') + (h ? h + ' h ' : '') + m + ' min';
  }
  var numero = new Intl.NumberFormat('es-PE');

  function dato(lista, nombre, valor) {
    var div = crear('div', 'dev-dato');
    div.append(crear('dt', null, nombre), crear('dd', null, valor));
    lista.appendChild(div);
  }

  // ---------- resumen ----------
  function pintarResumen(r) {
    ultimoResumen = r;
    var s = r.servidor;
    $('#version').textContent = 'v' + s.version.version + ' · ' + s.version.commit + ' · ' + s.entorno;
    var problemas = (r.ultimaHora.e5xx || 0) + (r.ultimaHora.errores_servidor || 0);
    var salud = $('#salud');
    salud.className = 'dev-salud ' + (problemas ? 'mal' : 'bien');
    salud.textContent = problemas
      ? '⚠ ' + problemas + ' error(es) del servidor en la última hora'
      : '✓ Funcionando sin errores del servidor en la última hora';

    var d = $('#datos');
    d.textContent = '';
    dato(d, 'Activo hace', duracion(Date.now() - s.activoDesde));
    dato(d, 'Memoria', s.memoriaMB + ' MB (heap ' + s.heapMB + ' MB)');
    dato(d, 'Base de datos', bytes(r.datos.baseBytes));
    dato(d, 'Fotos subidas', r.datos.fotos.n + ' · ' + bytes(r.datos.fotos.bytes));
    dato(d, 'Modelos', r.datos.productos.total + ' (' + r.datos.productos.visibles + ' visibles)');
    var ses = r.datos.sesiones.map(function (x) { return x.n + ' ' + (x.rol === 'admin' ? 'gerencia' : 'programador'); }).join(', ');
    dato(d, 'Sesiones abiertas', ses || 'ninguna');
    dato(d, 'Node', s.node + ' · sirve /' + s.web);

    pintarMetricas();
    pintarGrafico(r.serie);

    var lista = $('#servicios');
    lista.textContent = '';
    [
      ['Registro interno', true, 'Guarda ' + r.monitoreo.retencionDias + ' días de actividad en la base de datos.'],
      ['Sentry', r.monitoreo.sentry, r.monitoreo.sentry ? 'Recibe los errores del servidor y del navegador.' : 'Inactivo: falta la variable SENTRY_DSN.'],
      ['Alertas al celular (ntfy)', r.monitoreo.alertas, r.monitoreo.alertas ? 'Envía avisos de errores, bloqueos y reinicios.' : 'Inactivo: falta la variable ALERTA_NTFY_TOPIC.'],
      ['Monitor de caídas (UptimeRobot)', null, 'Externo: revisa /salud cada 5 minutos y avisa si la página no responde.'],
    ].forEach(function (x) {
      var li = crear('li', 'dev-servicio');
      var estado = crear('span', 'dev-etiqueta ' + (x[1] === true ? 'bien' : x[1] === false ? 'mal' : 'neutro'), x[1] === true ? 'Activo' : x[1] === false ? 'Inactivo' : 'Externo');
      var texto = crear('div');
      texto.append(crear('strong', null, x[0]), crear('p', null, x[2]));
      li.append(estado, texto);
      lista.appendChild(li);
    });
  }

  function pintarMetricas() {
    if (!ultimoResumen) return;
    var m = periodo === 'hora' ? ultimoResumen.ultimaHora : ultimoResumen.ultimoDia;
    var lista = $('#metricas');
    lista.textContent = '';
    [
      ['Solicitudes', m.solicitudes],
      ['Errores 5xx', m.e5xx, 'mal'],
      ['Respuestas 4xx', m.e4xx],
      ['Errores del navegador', m.errores_navegador, 'mal'],
      ['Bloqueos por límite', m.bloqueos],
      ['Accesos fallidos', m.accesos_fallidos],
      ['Acciones en el panel', m.acciones_panel],
      ['Tiempo típico (p50)', (m.p50 || 0) + ' ms'],
      ['Tiempo lento (p95)', (m.p95 || 0) + ' ms'],
    ].forEach(function (x) {
      var div = crear('div', 'dev-metrica' + (x[2] && Number(x[1]) > 0 ? ' ' + x[2] : ''));
      div.append(crear('dt', null, x[0]), crear('dd', null, typeof x[1] === 'number' || x[1] == null ? numero.format(x[1] || 0) : x[1]));
      lista.appendChild(div);
    });
  }

  // Barras de solicitudes por hora; las horas con errores llevan su número
  function pintarGrafico(serie) {
    var g = $('#grafico');
    g.textContent = '';
    var porHora = {};
    serie.forEach(function (s) { porHora[s.hora] = s; });
    var ahora = Math.floor(Date.now() / 3600000) * 3600000;
    var horas = [];
    for (var i = 23; i >= 0; i--) horas.push(ahora - i * 3600000);
    var max = Math.max.apply(null, horas.map(function (h) { return (porHora[h] && porHora[h].solicitudes) || 0; }).concat([1]));
    horas.forEach(function (h) {
      var s = porHora[h] || { solicitudes: 0, errores: 0 };
      var col = crear('div', 'dev-barra');
      var etiqueta = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit' }).format(new Date(h));
      col.title = etiqueta + ' — ' + s.solicitudes + ' solicitudes, ' + s.errores + ' errores';
      var barra = crear('span', 'dev-barra-relleno');
      barra.style.height = Math.max(2, (s.solicitudes / max) * 100) + '%';
      col.appendChild(barra);
      if (s.errores) col.appendChild(crear('span', 'dev-barra-error', String(s.errores)));
      col.appendChild(crear('span', 'dev-barra-hora', new Date(h).getHours() % 6 === 0 ? etiqueta : ''));
      g.appendChild(col);
    });
  }

  document.querySelectorAll('[data-periodo]').forEach(function (b) {
    b.addEventListener('click', function () {
      periodo = b.getAttribute('data-periodo');
      document.querySelectorAll('[data-periodo]').forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      pintarMetricas();
    });
  });

  // ---------- fallas agrupadas ----------
  function pintarErrores(lista) {
    var t = $('#errores');
    t.textContent = '';
    $('#errores-cuenta').textContent = lista.length ? lista.length + ' tipos de falla distintos' : '';
    if (!lista.length) {
      var tr = crear('tr');
      var td = crear('td', 'dev-vacio', 'Sin fallas registradas.');
      td.colSpan = 5;
      tr.appendChild(td);
      t.appendChild(tr);
      return;
    }
    lista.forEach(function (e) {
      var tr = crear('tr');
      tr.append(
        crear('td', null, e.tipo === 'cliente' ? 'Navegador' : e.tipo === 'error' ? 'Servidor' : TIPOS[e.tipo] || e.tipo),
        crear('td', 'dev-mensaje', e.mensaje || '—'),
        crear('td', 'dev-num', numero.format(e.veces)),
        crear('td', 'dev-hora', hora(e.ultimo)),
        crear('td', 'dev-ruta', e.ruta || '—')
      );
      t.appendChild(tr);
    });
  }

  // ---------- registro ----------
  function filtros() {
    var f = $('#filtros');
    return 'tipo=' + encodeURIComponent(f.tipo.value) + '&nivel=' + encodeURIComponent(f.nivel.value) + '&q=' + encodeURIComponent(f.q.value.trim());
  }

  function filaEvento(e) {
    var tr = crear('tr', 'nivel-' + e.nivel);
    var detalle = e.mensaje || ((e.metodo || '') + ' ' + (e.ruta || ''));
    var celda = crear('td', 'dev-mensaje');
    var boton = crear('button', 'dev-enlace', detalle.trim() || '—');
    boton.type = 'button';
    boton.addEventListener('click', function () {
      $('#detalle-json').textContent = JSON.stringify(Object.assign({}, e, { fecha: new Date(e.ts).toISOString() }), null, 2);
      $('#detalle').showModal();
    });
    celda.appendChild(boton);
    tr.append(
      crear('td', 'dev-hora', hora(e.ts)),
      crear('td', null, TIPOS[e.tipo] || e.tipo),
      celda,
      crear('td', 'dev-num', e.estado != null ? String(e.estado) : ''),
      crear('td', 'dev-num', e.ms != null ? String(e.ms) : ''),
      crear('td', 'dev-ip', e.ip || '')
    );
    return tr;
  }

  function cargarEventos(mas) {
    var url = '/api/dev/eventos?limite=100&' + filtros() + (mas && ultimoId ? '&antes=' + ultimoId : '');
    return api(url).then(function (lista) {
      var t = $('#eventos');
      if (!mas) t.textContent = '';
      lista.forEach(function (e) { t.appendChild(filaEvento(e)); });
      if (lista.length) ultimoId = lista[lista.length - 1].id;
      $('#mas').hidden = lista.length < 100;
      if (!mas && !lista.length) {
        var tr = crear('tr');
        var td = crear('td', 'dev-vacio', 'No hay eventos con esos filtros.');
        td.colSpan = 6;
        tr.appendChild(td);
        t.appendChild(tr);
      }
    });
  }

  var espera;
  $('#filtros').addEventListener('input', function () {
    clearTimeout(espera);
    espera = setTimeout(function () { cargarEventos(false).catch(function (err) { avisar(err.message, 'error'); }); }, 300);
  });
  $('#filtros').addEventListener('submit', function (e) { e.preventDefault(); });
  $('#mas').addEventListener('click', function () { cargarEventos(true).catch(function (err) { avisar(err.message, 'error'); }); });

  // ---------- pruebas ----------
  $('#probar-alerta').addEventListener('click', function () {
    api('/api/dev/prueba-alerta', { method: 'POST', body: {} })
      .then(function (r) { avisar(r.enviada ? 'Alerta enviada. Revisa tu celular.' : 'Alerta registrada (ntfy no está configurado).'); cargarTodo(); })
      .catch(function (err) { avisar(err.message, 'error'); });
  });
  $('#probar-error').addEventListener('click', function () {
    api('/api/dev/prueba-error', { method: 'POST', body: {} })
      .catch(function () { avisar('Error de prueba generado. Aparece en Fallas y en el registro.'); cargarTodo(); });
  });

  // ---------- carga y actualización ----------
  function cargarTodo() {
    return Promise.all([
      api('/api/dev/resumen').then(pintarResumen),
      api('/api/dev/errores?dias=7').then(pintarErrores),
      cargarEventos(false),
    ]).catch(function (err) { avisar(err.message, 'error'); });
  }

  function programar() {
    clearInterval(temporizador);
    if (!$('#auto').checked) return;
    temporizador = setInterval(function () {
      if (document.hidden || $('#vista-panel').hidden) return;
      // No recargar el registro si se está paginando hacia atrás
      if ($('#eventos').children.length > 100) {
        api('/api/dev/resumen').then(pintarResumen).catch(function () {});
      } else {
        cargarTodo();
      }
    }, 15000);
  }
  $('#auto').addEventListener('change', programar);

  api('/api/dev/sesion').then(entrar).catch(function () { mostrar('login'); });
})();
