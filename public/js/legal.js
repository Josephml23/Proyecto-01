// Páginas legales: año del pie y enlaces de WhatsApp con el número configurado.
(function () {
  var cfg = window.OA_CONFIG || {};
  var anio = document.getElementById('anio');
  if (anio) anio.textContent = new Date().getFullYear();
  if (cfg.whatsapp) {
    document.querySelectorAll('[data-wa]').forEach(function (a) { a.href = 'https://wa.me/' + cfg.whatsapp; });
  }
})();
