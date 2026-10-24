// Decide antes del primer pintado si se muestra la intro del lente.
// Se muestra en cada visita; solo se omite con ?intro=0.
(function () {
  if (/[?&]intro=0\b/.test(location.search)) return;
  // Quien llega por el enlace de un modelo va directo a su ficha
  if (/^#modelo\//.test(location.hash)) return;
  document.documentElement.classList.add('intro-on');
})();
