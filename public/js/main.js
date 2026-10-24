// Óptica Azul — sitio público: enlaces de contacto, catálogo con filtros,
// menú móvil y entradas al hacer scroll.
(function () {
  var cfg = window.OA_CONFIG || {};
  var root = document.documentElement;

  var NOMBRES_CATEGORIA = {
    oftalmica: 'Montura oftálmica',
    sol: 'Gafas de sol',
    deportiva: 'Deportiva',
    lectura: 'Lectura',
  };
  var NOMBRES_PUBLICO = { unisex: 'Unisex', mujer: 'Mujer', hombre: 'Hombre', infantil: 'Niños' };

  function enlaceWa(mensaje) {
    return 'https://wa.me/' + (cfg.whatsapp || '') + '?text=' + encodeURIComponent(mensaje || cfg.mensajeGeneral || '');
  }

  // ---------- Contacto ----------
  function aplicarContacto(scope) {
    scope.querySelectorAll('[data-wa]').forEach(function (a) {
      a.href = enlaceWa(a.getAttribute('data-wa') || cfg.mensajeGeneral);
    });
    if (cfg.tiktok) {
      scope.querySelectorAll('[data-tiktok]').forEach(function (a) { a.href = 'https://www.tiktok.com/@' + cfg.tiktok; });
      scope.querySelectorAll('[data-tiktok-usuario]').forEach(function (el) { el.textContent = '@' + cfg.tiktok; });
    }
  }
  aplicarContacto(document);

  var anio = document.getElementById('anio');
  if (anio) anio.textContent = new Date().getFullYear();

  // ---------- Botón flotante: se oculta mientras se ve la portada ----------
  // La portada ya tiene su enlace a WhatsApp; así el botón no tapa el texto.
  var flotante = document.querySelector('.wa-flotante');
  var heroe = document.querySelector('.heroe');
  if (flotante && heroe && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entradas) {
      flotante.classList.toggle('oculto', entradas[0].isIntersecting);
    }, { threshold: 0.35 }).observe(heroe);
  }

  // ---------- Menú móvil ----------
  var botonMenu = document.querySelector('.boton-menu');
  var menu = document.getElementById('menu-movil');
  if (botonMenu && menu) {
    botonMenu.addEventListener('click', function () {
      var abierto = botonMenu.getAttribute('aria-expanded') === 'true';
      botonMenu.setAttribute('aria-expanded', String(!abierto));
      botonMenu.textContent = abierto ? 'Menú' : 'Cerrar';
      menu.hidden = abierto;
    });
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a')) {
        botonMenu.setAttribute('aria-expanded', 'false');
        botonMenu.textContent = 'Menú';
        menu.hidden = true;
      }
    });
  }

  // ---------- Héroe: revelar eslogan y botón ----------
  function revelarHeroe() {
    var piezas = document.querySelectorAll('.heroe-texto > *');
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    piezas.forEach(function (el, i) {
      if (reduce || !el.animate) { el.style.opacity = 1; return; }
      el.animate(
        [{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }],
        { duration: 800, delay: 120 + i * 90, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
      );
    });
  }
  if (root.classList.contains('intro-on')) {
    window.addEventListener('oa:revelar', revelarHeroe, { once: true });
  } else {
    revelarHeroe();
  }

  // ---------- Entradas al hacer scroll ----------
  var observador = 'IntersectionObserver' in window
    ? new IntersectionObserver(function (entradas) {
        entradas.forEach(function (en) {
          if (en.isIntersecting) {
            en.target.classList.add('visible');
            observador.unobserve(en.target);
          }
        });
      }, { rootMargin: '0px 0px -12% 0px', threshold: 0.05 })
    : null;

  function observar(el) {
    if (!observador || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var r = el.getBoundingClientRect();
    if (r.top < window.innerHeight * 0.9) return; // ya está a la vista: no ocultar
    Array.prototype.forEach.call(el.children, function (hijo, i) { hijo.style.setProperty('--i', i); });
    el.classList.add('revelar-listo');
    observador.observe(el);
  }
  document.querySelectorAll('[data-reveal]').forEach(observar);

  // ---------- Contacto: pestañas WhatsApp / Ubicación ----------
  // Pestañas del contacto
  document.querySelectorAll('[role="tablist"]').forEach(function (lista) {
    var pestanas = Array.prototype.slice.call(lista.querySelectorAll('[role="tab"]'));
    function activar(tab, enfocar) {
      if (tab.getAttribute('aria-selected') === 'true') return;
      pestanas.forEach(function (t) {
        var on = t === tab;
        var panel = document.getElementById(t.getAttribute('aria-controls'));
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        panel.hidden = !on;
        // La animación de entrada solo corre al cambiar de pestaña, no al cargar
        panel.classList.remove('entrando');
        if (on) {
          void panel.offsetWidth;
          panel.classList.add('entrando');
        }
      });
      if (enfocar) tab.focus({ preventScroll: true });
    }
    pestanas.forEach(function (tab, i) {
      tab.addEventListener('click', function () { activar(tab); });
      tab.addEventListener('keydown', function (e) {
        var paso = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!paso) return;
        e.preventDefault();
        activar(pestanas[(i + paso + pestanas.length) % pestanas.length], true);
      });
    });
  });

  // Temas del mensaje: cambian la vista previa y el enlace del chat
  var temas = document.querySelectorAll('.wa-tema');
  var waTexto = document.getElementById('wa-texto');
  var waAbrir = document.getElementById('wa-abrir');
  temas.forEach(function (b) {
    b.addEventListener('click', function () {
      var mensaje = b.getAttribute('data-mensaje');
      temas.forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      waTexto.textContent = mensaje;
      waAbrir.href = enlaceWa(mensaje);
      if (waTexto.parentNode.animate) {
        waTexto.parentNode.animate(
          [{ opacity: 0.4, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
          { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
      }
    });
  });

  // ---------- Catálogo ----------
  var rejilla = document.getElementById('rejilla');
  var cuenta = document.getElementById('catalogo-cuenta');
  var filtros = document.querySelectorAll('.filtro');
  var productos = [];
  var filtroActual = 'todos';

  function crear(tag, clase, texto) {
    var el = document.createElement(tag);
    if (clase) el.className = clase;
    if (texto != null) el.textContent = texto;
    return el;
  }

  function tarjeta(p, i) {
    var li = crear('li', 'producto');
    li.style.setProperty('--i', i % 4);
    var enlace = crear('a', 'producto-enlace');
    enlace.href = '#modelo/' + p.id;
    enlace.setAttribute('aria-label', 'Ver fotos e información de ' + p.nombre + ', ' + p.marca);
    enlace.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      abrirFicha(p.id, true);
    });
    li.appendChild(enlace);

    var foto = crear('div', 'producto-foto');
    var img = crear('img', 'principal');
    img.src = p.imagenes[0];
    img.alt = p.nombre + ' de ' + p.marca;
    img.width = 1000;
    img.height = 1250;
    img.loading = 'lazy';
    img.decoding = 'async';
    foto.appendChild(img);

    if (p.imagenes[1]) {
      foto.classList.add('tiene-alt');
      var alt = crear('img', 'alt');
      alt.src = p.imagenes[1];
      alt.alt = p.nombre + ', otra vista';
      alt.width = 1000;
      alt.height = 1250;
      alt.loading = 'lazy';
      alt.decoding = 'async';
      foto.appendChild(alt);
      foto.appendChild(crear('span', 'producto-fotos', p.imagenes.length + ' fotos'));
    }
    enlace.appendChild(foto);

    enlace.appendChild(crear('p', 'producto-marca', p.marca));
    enlace.appendChild(crear('h3', 'producto-nombre', p.nombre));
    enlace.appendChild(crear('p', 'producto-tipo', tipoDe(p)));
    if (p.descripcion) enlace.appendChild(crear('p', 'producto-desc', p.descripcion));
    var ver = crear('span', 'producto-ver', 'Ver modelo');
    ver.insertAdjacentHTML('beforeend', '<svg aria-hidden="true"><use href="#i-flecha"/></svg>');
    enlace.appendChild(ver);
    return li;
  }

  function tipoDe(p) {
    return [NOMBRES_CATEGORIA[p.categoria], NOMBRES_PUBLICO[p.publico]].filter(Boolean).join(' · ');
  }

  // ---------- Ficha de producto ----------
  var ficha = document.getElementById('ficha');
  var fichaCuerpo = document.getElementById('ficha-cuerpo');
  var fichaImg = document.getElementById('ficha-img');
  var fichaFoto = document.getElementById('ficha-foto');
  var fichaMinis = document.getElementById('ficha-miniaturas');
  var btnAnt = document.getElementById('ficha-ant');
  var btnSig = document.getElementById('ficha-sig');
  var btnFotoAnt = document.getElementById('ficha-foto-ant');
  var btnFotoSig = document.getElementById('ficha-foto-sig');
  var actual = null; // { lista, indice, foto }
  var abiertaConHistoria = false;
  var EASE_FICHA = 'cubic-bezier(0.22, 1, 0.36, 1)';

  function sinMovimiento() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches || !fichaCuerpo.animate;
  }

  function listaVisible() {
    var lista = productos.filter(coincide);
    return lista.length ? lista : productos;
  }

  function mostrarFoto(i, dir) {
    var p = actual.lista[actual.indice];
    var total = p.imagenes.length;
    actual.foto = (i + total) % total;
    fichaImg.src = p.imagenes[actual.foto];
    fichaImg.alt = p.nombre + ' de ' + p.marca + ', foto ' + (actual.foto + 1) + ' de ' + total;
    document.getElementById('ficha-contador').textContent = total > 1 ? (actual.foto + 1) + ' / ' + total : '';
    fichaMinis.querySelectorAll('button').forEach(function (b, k) {
      b.setAttribute('aria-current', String(k === actual.foto));
      if (k === actual.foto) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    if (dir && !sinMovimiento()) {
      fichaImg.animate(
        [{ opacity: 0.2, transform: 'translateX(' + (dir * 40) + 'px) scale(1.04)' }, { opacity: 1, transform: 'none' }],
        { duration: 520, easing: EASE_FICHA }
      );
    }
  }

  function pintarFicha() {
    var lista = actual.lista;
    var p = lista[actual.indice];
    document.getElementById('ficha-marca').textContent = p.marca;
    document.getElementById('ficha-nombre').textContent = p.nombre;
    document.getElementById('ficha-tipo').textContent = tipoDe(p);
    document.getElementById('ficha-desc').textContent = p.descripcion || '';
    var mensaje = mensajeDisponibilidad(p);
    document.getElementById('ficha-wa').href = enlaceWa(mensaje);
    document.getElementById('ficha-pos').textContent = 'Modelo ' + (actual.indice + 1) + ' de ' + lista.length;

    fichaMinis.textContent = '';
    if (p.imagenes.length > 1) {
      p.imagenes.forEach(function (src, k) {
        var li = crear('li');
        var b = crear('button');
        b.type = 'button';
        b.setAttribute('aria-label', 'Ver foto ' + (k + 1));
        var img = crear('img');
        img.src = src;
        img.alt = '';
        img.loading = 'lazy';
        b.appendChild(img);
        b.addEventListener('click', function () { mostrarFoto(k, k > actual.foto ? 1 : -1); });
        li.appendChild(b);
        fichaMinis.appendChild(li);
      });
    }
    btnFotoAnt.hidden = btnFotoSig.hidden = p.imagenes.length < 2;
    mostrarFoto(0);

    var hayVarios = lista.length > 1;
    btnAnt.disabled = btnSig.disabled = !hayVarios;
    document.getElementById('ficha-ant-nombre').textContent = hayVarios ? lista[(actual.indice - 1 + lista.length) % lista.length].nombre : '';
    document.getElementById('ficha-sig-nombre').textContent = hayVarios ? lista[(actual.indice + 1) % lista.length].nombre : '';
  }

  // Mensaje con el enlace del modelo: WhatsApp muestra su foto en la vista previa
  function enlaceModelo(p) {
    return location.origin + '/modelo/' + encodeURIComponent(p.id);
  }
  function mensajeDisponibilidad(p) {
    return 'Hola Óptica Azul, ¿tienen disponible este modelo?\n\n' + p.nombre + ' · ' + p.marca + '\n' + enlaceModelo(p);
  }

  function abrirFicha(id, conHistoria) {
    var lista = listaVisible();
    var indice = lista.findIndex(function (p) { return p.id === id; });
    if (indice === -1) {
      lista = productos;
      indice = productos.findIndex(function (p) { return p.id === id; });
    }
    if (indice === -1) return;
    actual = { lista: lista, indice: indice, foto: 0 };
    pintarFicha();
    if (conHistoria) {
      history.pushState({ ficha: true }, '', '#modelo/' + id);
      abiertaConHistoria = true;
    }
    if (!ficha.open) {
      ficha.classList.remove('cerrando');
      root.classList.add('ficha-abierta');
      ficha.showModal();
      document.getElementById('ficha-cerrar').focus({ preventScroll: true });
    }
  }

  // Paso al modelo anterior o siguiente con una transición deslizada
  function irA(dir) {
    if (!actual || actual.lista.length < 2 || actual.cambiando) return;
    var nuevo = (actual.indice + dir + actual.lista.length) % actual.lista.length;
    function cambiar() {
      actual.indice = nuevo;
      pintarFicha();
      history.replaceState(history.state, '', '#modelo/' + actual.lista[nuevo].id);
    }
    if (sinMovimiento()) return cambiar();
    actual.cambiando = true;
    var salida = fichaCuerpo.animate(
      [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(' + (-dir * 60) + 'px)' }],
      { duration: 220, easing: 'ease-in', fill: 'forwards' }
    );
    salida.onfinish = function () {
      cambiar();
      salida.cancel();
      fichaCuerpo.animate(
        [{ opacity: 0, transform: 'translateX(' + (dir * 80) + 'px)' }, { opacity: 1, transform: 'none' }],
        { duration: 560, easing: EASE_FICHA }
      );
      fichaImg.animate(
        [{ clipPath: dir > 0 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)', transform: 'scale(1.12)' }, { clipPath: 'inset(0 0 0 0)', transform: 'scale(1)' }],
        { duration: 760, easing: EASE_FICHA }
      );
      fichaCuerpo.querySelectorAll('.ficha-info > *').forEach(function (el, k) {
        el.animate(
          [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }],
          { duration: 560, delay: 80 + k * 60, easing: EASE_FICHA, fill: 'backwards' }
        );
      });
      actual.cambiando = false;
    };
  }

  function cerrarFicha(desdeHistoria) {
    if (!ficha.open) return;
    if (!desdeHistoria && abiertaConHistoria) {
      abiertaConHistoria = false;
      history.back(); // popstate vuelve a llamar con desdeHistoria = true
      return;
    }
    abiertaConHistoria = false;
    if (!desdeHistoria) history.replaceState(null, '', '#catalogo');
    function fin() {
      ficha.classList.remove('cerrando');
      ficha.close();
      root.classList.remove('ficha-abierta');
    }
    if (sinMovimiento()) return fin();
    ficha.classList.add('cerrando');
    setTimeout(fin, 230);
  }

  if (ficha) {
    btnAnt.addEventListener('click', function () { irA(-1); });
    btnSig.addEventListener('click', function () { irA(1); });
    btnFotoAnt.addEventListener('click', function () { mostrarFoto(actual.foto - 1, -1); });
    btnFotoSig.addEventListener('click', function () { mostrarFoto(actual.foto + 1, 1); });
    document.getElementById('ficha-cerrar').addEventListener('click', function () { cerrarFicha(false); });
    ficha.addEventListener('cancel', function (e) { e.preventDefault(); cerrarFicha(false); });
    // Clic en el fondo oscuro cierra
    ficha.addEventListener('click', function (e) {
      if (e.target !== ficha) return;
      var r = ficha.getBoundingClientRect();
      var fuera = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (fuera) cerrarFicha(false);
    });
    ficha.addEventListener('keydown', function (e) {
      if (e.target.closest && e.target.closest('input, textarea')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); irA(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); irA(-1); }
    });
    // Deslizar la foto con el dedo cambia de foto
    var toqueX = null;
    fichaFoto.addEventListener('touchstart', function (e) { toqueX = e.touches[0].clientX; }, { passive: true });
    fichaFoto.addEventListener('touchend', function (e) {
      if (toqueX == null) return;
      var dx = e.changedTouches[0].clientX - toqueX;
      toqueX = null;
      if (Math.abs(dx) > 45 && actual && actual.lista[actual.indice].imagenes.length > 1) {
        mostrarFoto(actual.foto + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
      }
    });
    window.addEventListener('popstate', function () {
      var m = /^#modelo\/(.+)$/.exec(location.hash);
      if (m && productos.length) abrirFicha(decodeURIComponent(m[1]), false);
      else cerrarFicha(true);
    });
  }

  function coincide(p) {
    if (filtroActual === 'todos') return true;
    return p.categoria === filtroActual || p.publico === filtroActual;
  }

  function pintar() {
    var lista = productos.filter(coincide);
    rejilla.textContent = '';
    if (!lista.length) {
      var vacio = crear('li', 'rejilla-vacia');
      vacio.append('Aún no hay modelos en esta categoría. ');
      var a = crear('a', null, 'Pregúntanos qué llega esta semana');
      a.href = enlaceWa('Hola Óptica Azul, ¿qué modelos nuevos llegan esta semana?');
      a.target = '_blank';
      a.rel = 'noopener';
      vacio.appendChild(a);
      rejilla.appendChild(vacio);
    } else {
      lista.forEach(function (p, i) {
        var li = tarjeta(p, i);
        rejilla.appendChild(li);
        if (li.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          li.animate(
            [{ opacity: 0, transform: 'translateY(20px)' }, { opacity: 1, transform: 'none' }],
            { duration: 600, delay: Math.min(i, 8) * 60, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }
          );
        }
      });
    }
    cuenta.textContent = lista.length === 1 ? '1 modelo' : lista.length + ' modelos';
  }

  filtros.forEach(function (b) {
    b.addEventListener('click', function () {
      filtroActual = b.getAttribute('data-filtro');
      filtros.forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      pintar();
    });
  });

  function cargar(url) {
    return fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    });
  }

  if (rejilla) {
    cargar('/api/productos')
      .then(function (lista) {
        productos = Array.isArray(lista) ? lista : [];
        pintar();
        // Enlace directo a un modelo: #modelo/<id>
        var m = /^#modelo\/(.+)$/.exec(location.hash);
        if (m) abrirFicha(decodeURIComponent(m[1]), false);
      })
      .catch(function () {
        rejilla.textContent = '';
        var li = crear('li', 'rejilla-vacia', 'No pudimos cargar el catálogo. Escríbenos por WhatsApp y te enviamos fotos de los modelos.');
        rejilla.appendChild(li);
      });
  }
})();
