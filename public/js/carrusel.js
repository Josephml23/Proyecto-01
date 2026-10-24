// Lunas que trabajamos: ruleta por categorías. Cada diapositiva muestra
// todas las lunas de una categoría; avanza sola, se detiene con el mouse
// encima o con el teclado dentro, y no tiene fin.
(function () {
  var carrusel = document.getElementById('carrusel');
  if (!carrusel) return;

  var INTERVALO = 6500;
  var EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
  var pista = document.getElementById('carrusel-pista');
  var ventana = carrusel.querySelector('.carrusel-ventana');
  var originales = Array.prototype.slice.call(pista.children);
  var n = originales.length;
  if (n < 2) return;

  // Copias antes y después para que el giro no tenga fin. Son solo visuales:
  // fuera del lector de pantalla y sin nada enfocable, pero se pueden tocar.
  function copia(el) {
    var c = el.cloneNode(true);
    c.setAttribute('aria-hidden', 'true');
    c.setAttribute('data-copia', '');
    c.querySelectorAll('button').forEach(function (b) {
      var s = document.createElement('span');
      s.className = b.className;
      s.innerHTML = b.innerHTML;
      b.replaceWith(s);
    });
    return c;
  }
  originales.slice().reverse().forEach(function (el) { pista.insertBefore(copia(el), pista.firstChild); });
  originales.forEach(function (el) { pista.appendChild(copia(el)); });
  var diapositivas = Array.prototype.slice.call(pista.children);

  var indice = n;
  var temporizador = null;
  var encima = false;
  var arrastrando = false;
  var abierto = false;

  function paso() {
    return diapositivas[1].offsetLeft - diapositivas[0].offsetLeft;
  }

  function colocar(animar, extra) {
    pista.classList.toggle('sin-transicion', !animar);
    pista.style.transform = 'translateX(' + (-indice * paso() + (extra || 0)) + 'px)';
    if (!animar) {
      pista.offsetWidth; // aplica sin animación
      pista.classList.remove('sin-transicion');
    }
  }

  // Si se pasó a las copias, vuelve en silencio a la diapositiva original equivalente
  function normalizar() {
    if (indice >= 2 * n) { indice -= n; colocar(false); }
    else if (indice < n) { indice += n; colocar(false); }
  }

  // Las lunas de la categoría que llega entran escalonadas mientras la pista se desliza
  function entrada(diapositiva, dir) {
    if (!diapositiva.animate) return;
    var cabeza = diapositiva.querySelector('.categoria-cabeza');
    cabeza.animate(
      [{ opacity: 0, transform: 'translateX(' + (dir * 40) + 'px)' }, { opacity: 1, transform: 'none' }],
      { duration: 900, delay: 250, easing: EASE, fill: 'backwards' }
    );
    diapositiva.querySelectorAll('.carta').forEach(function (carta, i) {
      carta.animate(
        [{ opacity: 0, transform: 'translateY(28px) scale(0.97)' }, { opacity: 1, transform: 'none' }],
        { duration: 900, delay: 380 + i * 90, easing: EASE, fill: 'backwards' }
      );
    });
  }

  function mover(dir) {
    normalizar();
    indice += dir;
    colocar(true);
    entrada(diapositivas[indice], dir);
  }

  pista.addEventListener('transitionend', function (e) {
    if (e.target === pista) normalizar();
  });

  // ---------- Avance automático ----------
  function programar() {
    clearTimeout(temporizador);
    if (encima || arrastrando || document.hidden || abierto) return;
    temporizador = setTimeout(function () {
      mover(1);
      programar();
    }, INTERVALO);
  }

  ventana.addEventListener('pointerenter', function (e) {
    if (e.pointerType !== 'mouse') return;
    encima = true;
    clearTimeout(temporizador);
  });
  ventana.addEventListener('pointerleave', function (e) {
    if (e.pointerType !== 'mouse') return;
    encima = false;
    programar();
  });
  // Con el teclado dentro del carrusel también se detiene (WCAG 2.2.2)
  carrusel.addEventListener('focusin', function () { encima = true; clearTimeout(temporizador); });
  carrusel.addEventListener('focusout', function (e) {
    if (carrusel.contains(e.relatedTarget)) return;
    encima = false;
    programar();
  });
  document.addEventListener('visibilitychange', programar);

  // ---------- Flechas y teclado ----------
  document.getElementById('carrusel-ant').addEventListener('click', function () { mover(-1); programar(); });
  document.getElementById('carrusel-sig').addEventListener('click', function () { mover(1); programar(); });
  carrusel.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); mover(-1); programar(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); mover(1); programar(); }
  });

  // ---------- Deslizar con el dedo o arrastrar ----------
  var inicioX = null;
  var inicioY = 0;
  var deltaX = 0;
  ventana.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    inicioX = e.clientX;
    inicioY = e.clientY;
    deltaX = 0;
  });
  ventana.addEventListener('pointermove', function (e) {
    if (inicioX == null) return;
    var dx = e.clientX - inicioX;
    if (!arrastrando) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - inicioY)) return;
      arrastrando = true;
      clearTimeout(temporizador);
      normalizar();
      ventana.setPointerCapture(e.pointerId);
    }
    deltaX = dx;
    colocar(false, dx);
  });
  function soltar() {
    var eraArrastre = arrastrando;
    inicioX = null;
    arrastrando = false;
    if (!eraArrastre) return;
    if (Math.abs(deltaX) > 60) {
      var dir = deltaX < 0 ? 1 : -1;
      indice += dir;
      colocar(true);
      entrada(diapositivas[indice], dir);
    } else {
      colocar(true);
    }
    programar();
  }
  ventana.addEventListener('pointerup', soltar);
  ventana.addEventListener('pointercancel', soltar);

  window.addEventListener('resize', function () { colocar(false); });

  // ---------- Detalle de una luna: crece desde la tarjeta tocada ----------
  var dialogo = document.getElementById('luna-detalle');
  var cartaOrigen = null;

  function desdeTarjeta(carta) {
    var a = carta.getBoundingClientRect();
    var b = dialogo.getBoundingClientRect();
    return 'translate(' + (a.left - b.left) + 'px, ' + (a.top - b.top) + 'px) scale(' + (a.width / b.width) + ', ' + (a.height / b.height) + ')';
  }

  function abrirDetalle(carta) {
    if (!dialogo || abierto) return;
    var titulo = carta.querySelector('h4').textContent;
    var img = carta.querySelector('.carta-foto img');
    var grupo = carta.closest('.categoria').getAttribute('aria-label');
    document.getElementById('luna-detalle-img').src = img.src;
    document.getElementById('luna-detalle-img').alt = img.alt;
    document.getElementById('luna-detalle-categoria').textContent = grupo;
    document.getElementById('luna-detalle-titulo').textContent = titulo;
    document.getElementById('luna-detalle-resumen').textContent = carta.querySelector('.carta-cuerpo > p').textContent;
    document.getElementById('luna-detalle-cuerpo').innerHTML = carta.querySelector('.carta-detalle').innerHTML;
    var cfg = window.OA_CONFIG || {};
    var mensaje = 'Hola Óptica Azul, quisiera información y precio de las lunas ' + titulo + '.';
    document.getElementById('luna-detalle-wa').href = 'https://wa.me/' + (cfg.whatsapp || '51924448353') + '?text=' + encodeURIComponent(mensaje);

    abierto = true;
    cartaOrigen = carta;
    clearTimeout(temporizador);
    document.documentElement.classList.add('ficha-abierta');
    dialogo.classList.remove('cerrando');
    dialogo.showModal();
    dialogo.querySelector('.luna-detalle-info').scrollTop = 0;
    document.getElementById('luna-detalle-cerrar').focus({ preventScroll: true });

    if (!dialogo.animate) return;
    // La ventana crece desde la tarjeta; el contenido aparece después, escalonado
    dialogo.animate(
      [{ transform: desdeTarjeta(carta), borderRadius: '18px', opacity: 0.4 }, { transform: 'none', borderRadius: '22px', opacity: 1 }],
      { duration: 720, easing: EASE }
    );
    document.getElementById('luna-detalle-img').animate(
      [{ transform: 'scale(1.15)' }, { transform: 'scale(1)' }],
      { duration: 1200, easing: EASE }
    );
    var piezas = dialogo.querySelectorAll('.luna-detalle-info > *, #luna-detalle-cuerpo > *, .luna-detalle-cerrar');
    piezas.forEach(function (el, i) {
      el.animate(
        [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }],
        { duration: 600, delay: 260 + i * 55, easing: EASE, fill: 'backwards' }
      );
    });
  }

  function terminarCierre() {
    dialogo.classList.remove('cerrando');
    dialogo.close();
    document.documentElement.classList.remove('ficha-abierta');
    abierto = false;
    encima = false;
    programar();
  }

  function cerrarDetalle() {
    if (!dialogo.open || dialogo.classList.contains('cerrando')) return;
    dialogo.classList.add('cerrando');
    if (!dialogo.animate || !cartaOrigen) return terminarCierre();
    // Vuelve a encogerse hacia su tarjeta
    var anim = dialogo.animate(
      [{ transform: 'none', borderRadius: '22px', opacity: 1 }, { transform: desdeTarjeta(cartaOrigen), borderRadius: '18px', opacity: 0 }],
      { duration: 460, easing: 'cubic-bezier(0.55, 0, 0.45, 1)', fill: 'forwards' }
    );
    anim.onfinish = function () {
      terminarCierre();
      anim.cancel();
    };
  }

  if (dialogo) {
    pista.addEventListener('click', function (e) {
      var carta = e.target.closest('.carta');
      if (carta && Math.abs(deltaX) <= 8) abrirDetalle(carta);
    });
    document.getElementById('luna-detalle-cerrar').addEventListener('click', cerrarDetalle);
    dialogo.addEventListener('cancel', function (e) { e.preventDefault(); cerrarDetalle(); });
    dialogo.addEventListener('click', function (e) {
      if (e.target !== dialogo) return;
      var r = dialogo.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) cerrarDetalle();
    });
  }

  colocar(false);
  programar();
})();
