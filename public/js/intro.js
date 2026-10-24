// Intro: la página se ve borrosa; unas gafas se acercan y la "cámara"
// atraviesa el lente derecho. Al cruzarlo, todo queda nítido.
(function () {
  var root = document.documentElement;
  var intro = document.getElementById('intro');

  function revelar() {
    window.dispatchEvent(new CustomEvent('oa:revelar'));
  }

  if (!intro) return;
  if (!root.classList.contains('intro-on') || !window.gsap) {
    root.classList.remove('intro-on');
    intro.remove();
    revelar();
    return;
  }

  root.classList.add('intro-js');
  var gsap = window.gsap;
  var capa = intro.querySelector('.intro-blur');
  var gafas = intro.querySelector('.intro-gafas');
  var lentes = gafas.querySelectorAll('.lente');
  var pista = intro.querySelector('.intro-hint');
  var entrando = false;
  var terminado = false;
  var esperaAuto;

  // Los dos "agujeros" nítidos de la capa siguen a los lentes en cada cuadro.
  function seguirLentes() {
    for (var i = 0; i < lentes.length; i++) {
      var r = lentes[i].getBoundingClientRect();
      var n = i + 1;
      capa.style.setProperty('--x' + n, (r.left + r.width / 2).toFixed(1) + 'px');
      capa.style.setProperty('--y' + n, (r.top + r.height / 2).toFixed(1) + 'px');
      capa.style.setProperty('--r' + n, Math.max(0, r.width / 2 - 3).toFixed(1) + 'px');
    }
  }

  function bloquear(e) {
    if (!terminado) e.preventDefault();
  }

  function alAvanzar(e) {
    if (e.type === 'keydown') {
      if (!['Enter', ' ', 'ArrowDown', 'PageDown'].includes(e.key)) return;
      e.preventDefault();
    }
    enfocar();
  }

  function escuchar(on) {
    var fn = on ? 'addEventListener' : 'removeEventListener';
    window[fn]('wheel', bloquear, { passive: false });
    window[fn]('touchmove', bloquear, { passive: false });
    window[fn]('wheel', alAvanzar);
    window[fn]('keydown', alAvanzar);
    intro[fn]('pointerdown', alAvanzar);
  }

  function terminar() {
    if (terminado) return;
    terminado = true;
    clearTimeout(esperaAuto);
    gsap.ticker.remove(seguirLentes);
    escuchar(false);
    intro.remove();
    root.classList.remove('intro-on', 'intro-js');
    window.scrollTo(0, 0);
    revelar();
  }

  function enfocar() {
    if (entrando || terminado) return;
    entrando = true;
    clearTimeout(esperaAuto);
    gsap.killTweensOf(gafas);

    // Se escala desde el centro de las gafas; se calcula el desplazamiento
    // para que el lente derecho termine justo en el centro de la pantalla.
    var lente = lentes[1].getBoundingClientRect();
    var caja = gafas.getBoundingClientRect();
    var lx = lente.left + lente.width / 2;
    var ly = lente.top + lente.height / 2;
    var gx = caja.left + caja.width / 2;
    var gy = caja.top + caja.height / 2;
    var actual = gsap.getProperty(gafas, 'scale');
    var diagonal = Math.hypot(window.innerWidth, window.innerHeight);
    var escala = actual * (diagonal / (lente.width / 2)) * 1.2;
    var k = escala / actual;
    var dx = window.innerWidth / 2 - gx - k * (lx - gx);
    var dy = window.innerHeight / 2 - gy - k * (ly - gy);

    gsap.timeline({ onComplete: terminar })
      .to(pista, { opacity: 0, duration: 0.25 }, 0)
      .to(gafas, {
        x: '+=' + dx,
        y: '+=' + dy,
        rotation: 0,
        scale: escala,
        duration: 1.15,
        ease: 'power3.in',
      }, 0)
      // Al cruzar el cristal el desenfoque se disuelve (0.8 s, ease-out)
      .to(capa, { '--blur': '0px', '--tinte': 0, duration: 0.8, ease: 'power2.out' }, 0.75)
      .to(gafas, { opacity: 0, duration: 0.3 }, 1.0);
  }

  escuchar(true);
  gsap.ticker.add(seguirLentes);

  // Acercamiento tipo dolly-in hacia el centro de la pantalla
  gsap.timeline({
    onComplete: function () {
      esperaAuto = setTimeout(enfocar, 1600);
    },
  })
    .fromTo(gafas,
      { opacity: 0, scale: 0.3, y: '22vh', rotation: -8 },
      { opacity: 1, scale: 1, y: 0, rotation: 0, duration: 1.7, ease: 'power3.out' })
    .fromTo(pista, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }, '-=0.5');
})();
