# Rearma «Lunas que trabajamos»: una diapositiva por categoría con todas sus lunas.
# Uso: python scripts/carrusel-categorias.py
import re
from pathlib import Path

raiz = Path(__file__).resolve().parent.parent
ruta = raiz / 'public' / 'index.html'
s = ruta.read_text(encoding='utf-8')

ALT = {
    'multifocales': 'Luna progresiva sobre un texto, enfocando distintas distancias',
    'bifocales': 'Luna bifocal con el segmento de lectura visible en la parte inferior',
    'policarbonato': 'Lentes deportivos con lunas intercambiables de policarbonato',
    'resina': 'Lentes de lunas de resina sobre un libro abierto',
    'cristal': 'Grabado antiguo de un taller donde se tallan lunas de cristal',
    'nk': 'Esquema de una luna gruesa que desvía los rayos de luz',
    'blue': 'Persona frente a la computadora con la pantalla reflejada en sus lentes',
    'antirreflejo': 'Comparación de una luna con reflejos y otra con antirreflejo',
    'transitions': 'Lentes fotocromáticos oscurecidos bajo la luz del sol',
    'photogray': 'Lentes de lunas grises sobre la arena de una playa',
    'panal': 'Panal de abejas con sus celdas hexagonales',
    'freeform': 'Técnico tallando una luna en una máquina de laboratorio óptico',
    'varilux': 'Vista de una calle de noche a través de una luna progresiva Varilux',
    'duraquarz': 'Persona limpiando sus lentes con un paño',
}
GRUPOS = [
    ('vision', 'Tipo de visión', 'Según las distancias que necesitas ver con claridad.'),
    ('material', 'Material', 'El material decide el peso, el grosor y la resistencia.'),
    ('tratamientos', 'Tratamientos', 'Capas y tecnologías que cuidan tu vista frente a la luz y las pantallas.'),
    ('marcas', 'Marcas', 'Líneas reconocidas con las que también trabajamos.'),
]

a = s.index('      <div class="carrusel" id="carrusel"')
b = s.index('    </section>', a)
bloque = s[a:b]
cartas = re.findall(r'<li class="carta" data-grupo="([a-z]+)">(.*?)\n          </li>', bloque, flags=re.S)


def ajustar(cuerpo):
    clave = re.search(r'img/lunas/([a-z]+)\.webp', cuerpo).group(1)
    cuerpo = re.sub(r'alt="[^"]*"', 'alt="{}"'.format(ALT[clave]), cuerpo, count=1)
    cuerpo = cuerpo.replace('<h3>', '<h4>').replace('</h3>', '</h4>')
    return '\n              <li class="carta">' + cuerpo.replace('\n          ', '\n            ') + '\n              </li>'


diapositivas = ''
for gid, nombre, desc in GRUPOS:
    propias = [ajustar(c) for g, c in cartas if g == gid]
    diapositivas += '''
          <section class="categoria" data-n="{n}" aria-roledescription="diapositiva" aria-label="{nombre}">
            <div class="categoria-cabeza">
              <h3>{nombre}</h3>
              <p>{desc}</p>
            </div>
            <ul class="categoria-cartas">{items}
            </ul>
          </section>'''.format(n=len(propias), nombre=nombre, desc=desc, items=''.join(propias))

nuevo = '''      <div class="carrusel" id="carrusel" aria-roledescription="carrusel" aria-label="Lunas que trabajamos">
        <div class="carrusel-ventana">
          <div class="carrusel-pista" id="carrusel-pista">{d}
          </div>
        </div>
        <button class="carrusel-btn carrusel-ant" id="carrusel-ant" type="button" aria-label="Categoría anterior"><svg aria-hidden="true"><use href="#i-flecha"/></svg></button>
        <button class="carrusel-btn carrusel-sig" id="carrusel-sig" type="button" aria-label="Categoría siguiente"><svg aria-hidden="true"><use href="#i-flecha"/></svg></button>
      </div>
'''.format(d=diapositivas)

s = s[:a] + nuevo + s[b:]
ruta.write_text(s, encoding='utf-8')
print('cartas:', len(cartas))
