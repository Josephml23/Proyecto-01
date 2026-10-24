// Envía al servidor los errores de JavaScript que ocurran en el navegador
// del visitante, para verlos en el panel del programador (y en Sentry).
(function () {
  var enviados = 0;
  var vistos = {};

  function reportar(datos) {
    if (enviados >= 10) return; // como mucho 10 por página
    var clave = datos.mensaje + '|' + datos.linea;
    if (vistos[clave]) return;
    vistos[clave] = true;
    enviados += 1;
    datos.url = location.pathname + location.hash;
    try {
      fetch('/api/errores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos),
        keepalive: true,
        credentials: 'same-origin',
      }).catch(function () {});
    } catch (e) {}
  }

  window.addEventListener('error', function (e) {
    // Errores de recursos (una imagen que no carga) no traen mensaje
    if (!e.message) return;
    reportar({
      mensaje: String(e.message),
      fuente: e.filename || '',
      linea: e.lineno || 0,
      columna: e.colno || 0,
      pila: e.error && e.error.stack ? String(e.error.stack) : '',
    });
  });

  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    reportar({
      mensaje: 'Promesa rechazada: ' + (r && r.message ? r.message : String(r)),
      pila: r && r.stack ? String(r.stack) : '',
    });
  });
})();
