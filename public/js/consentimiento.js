// Aviso de cookies: el mapa de Google (que usa cookies de Google) solo se
// carga si la persona lo acepta. La elección se recuerda en este navegador.
(function () {
  var CLAVE = 'oa_cookies';
  var aviso = document.getElementById('aviso-cookies');

  function leer() {
    try { return localStorage.getItem(CLAVE); } catch (e) { return null; }
  }
  function guardar(valor) {
    try { localStorage.setItem(CLAVE, valor); } catch (e) {}
  }

  function aplicar() {
    var aceptado = leer() === 'aceptar';
    document.querySelectorAll('iframe[data-src]').forEach(function (f) {
      if (aceptado && !f.getAttribute('src')) f.setAttribute('src', f.getAttribute('data-src'));
      if (!aceptado && f.getAttribute('src')) f.removeAttribute('src');
      f.hidden = !aceptado;
    });
    document.querySelectorAll('.mapa-bloqueado').forEach(function (el) { el.hidden = aceptado; });
  }

  function mostrarAviso(visible) {
    if (!aviso) return;
    aviso.hidden = !visible;
    if (visible) aviso.querySelector('[data-cookies]').focus({ preventScroll: true });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cookies]');
    if (b) {
      guardar(b.getAttribute('data-cookies'));
      mostrarAviso(false);
      aplicar();
      return;
    }
    if (e.target.closest('[data-configurar-cookies]')) mostrarAviso(true);
  });

  aplicar();
  if (!leer()) mostrarAviso(true);
})();
