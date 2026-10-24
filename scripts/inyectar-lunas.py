# Inserta la descripción completa de cada luna en sus tarjetas del carrusel
# y la ventana de detalle en public/index.html. Uso: python scripts/inyectar-lunas.py
import html
import json
import re
from pathlib import Path

raiz = Path(__file__).resolve().parent.parent
datos = json.loads((raiz / 'scripts' / 'lunas-detalle.json').read_text(encoding='utf-8'))
ruta = raiz / 'public' / 'index.html'
s = ruta.read_text(encoding='utf-8')


def detalle(clave):
    d = datos[clave]
    ideal = ''.join('<li>{}</li>'.format(html.escape(x)) for x in d['ideal'])
    return (
        '\n              <div class="carta-detalle" hidden>'
        '<p class="detalle-texto">{}</p>'
        '<ul class="detalle-ideal">{}</ul>'
        '<p class="detalle-nota">{}</p></div>'
    ).format(html.escape(d['texto']), ideal, html.escape(d['nota']))


def tarjeta(m):
    bloque = m.group(0)
    clave = re.search(r'img/lunas/([a-z]+)\.webp', bloque).group(1)
    bloque = re.sub(r'\s*<div class="carta-detalle" hidden>.*?</div>', '', bloque, flags=re.S)
    bloque = bloque.replace(
        '<span class="carta-marca">Óptica Azul</span>',
        '<button class="carta-mas" type="button">Ver más <span aria-hidden="true">+</span></button>',
    )
    return re.sub(r'(\n[ ]+</li>)$', lambda f: detalle(clave) + f.group(1), bloque)


# Cada tarjeta cierra con su </li> en una línea propia (las de "Ideal para" van en línea)
s, n = re.subn(r'<li class="carta"[^>]*>.*?\n[ ]+</li>', tarjeta, s, flags=re.S)

dialogo = '''  <!-- Detalle de una luna -->
  <dialog id="luna-detalle" class="luna-detalle" aria-labelledby="luna-detalle-titulo">
    <button class="ficha-cerrar luna-detalle-cerrar" id="luna-detalle-cerrar" type="button">Cerrar <span aria-hidden="true">✕</span></button>
    <div class="luna-detalle-foto"><img id="luna-detalle-img" src="" alt="" width="900" height="1125"></div>
    <div class="luna-detalle-info">
      <p class="carta-categoria" id="luna-detalle-categoria"></p>
      <h2 id="luna-detalle-titulo"></h2>
      <p class="luna-detalle-resumen" id="luna-detalle-resumen"></p>
      <div id="luna-detalle-cuerpo"></div>
      <a class="boton boton-wa-verde" id="luna-detalle-wa" href="https://wa.me/51933013068" target="_blank" rel="noopener">
        <svg class="h-5 w-5" aria-hidden="true"><use href="#i-wa"/></svg>
        Consultar por esta luna
      </a>
    </div>
  </dialog>

'''
if 'id="luna-detalle"' not in s:
    s = s.replace('  <!-- Ficha de producto:', dialogo + '  <!-- Ficha de producto:', 1)

ruta.write_text(s, encoding='utf-8')
print('tarjetas actualizadas:', n)
