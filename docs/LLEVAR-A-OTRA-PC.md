# Usar tu computadora como servidor de Óptica Azul

## Encender la página

Doble clic en **«Óptica Azul»** del escritorio (o en `Encender Optica Azul.bat`). Se abre una ventana que:

- enciende la página y el túnel de Cloudflare;
- muestra la **dirección pública** (`https://….trycloudflare.com`) y la copia sola al portapapeles;
- tiene botones para **copiar**, **abrir**, **enviar por WhatsApp** y entrar a los **paneles**;
- vuelve a encender el servidor o el túnel si se caen (si el túnel se reconecta, la dirección cambia y la ventana muestra la nueva);
- evita que la computadora se suspenda mientras está encendida.

Para apagar: botón **«Apagar la página»** o cerrar la ventana.

## Llevarla a otra computadora

### En esta computadora
1. Doble clic en **`Preparar para otra PC.bat`**.
2. Se crea **`entrega\OpticaAzul-para-otra-PC.zip`** (≈ 6 MB) con el código, el lanzador, el instalador y un **respaldo de los datos** (modelos, fotos y contraseñas).
3. Cópialo a la otra PC (USB, Google Drive, etc.). **No lo compartas**: incluye los datos de la tienda.

### En la otra computadora (Windows 10 u 11)
1. Descomprime el ZIP donde quieras, por ejemplo `C:\OpticaAzul`.
2. Doble clic en **`Instalar Optica Azul.bat`**. El instalador:
   - revisa Node.js y, si falta, ofrece instalarlo con winget (o descárgalo de https://nodejs.org, versión LTS);
   - instala las dependencias y compila la página;
   - descarga `cloudflared` desde el GitHub oficial de Cloudflare;
   - restaura el respaldo de datos que viene en la carpeta `respaldos`;
   - crea el acceso directo **«Óptica Azul»** en el escritorio y pregunta si quieres que se encienda sola al prender la PC.
3. Doble clic en **«Óptica Azul»** del escritorio. Listo.

Las contraseñas de los paneles son las mismas que en la computadora anterior.

**Importante:** usa la página en **una sola computadora a la vez**. Si la enciendes en las dos, cada una tendrá sus propios datos y se irán separando.

## Respaldos

Doble clic en **`Crear respaldo.bat`**: guarda una copia en `respaldos\respaldo-optica-azul-FECHA.zip`. Se puede hacer con la página encendida. Conviene hacerlo cada semana o después de cargar muchos modelos.

Para restaurar un respaldo a mano (con la página apagada):

```bash
node scripts/respaldo.js restaurar respaldos\respaldo-optica-azul-FECHA.zip
```

## Requisitos de la computadora que sirve la página

- Encendida y conectada a internet mientras la página deba estar disponible.
- Windows actualizado (pasa a ser un servidor público).
- La velocidad de **subida** de internet define qué tan rápido carga para los visitantes.

## Dirección fija (opcional)

Con el túnel gratuito la dirección cambia cada vez que se enciende. Con el dominio **opticaazul.pe** conectado a una cuenta gratis de Cloudflare se puede crear un **túnel con nombre**, y la dirección será siempre `https://opticaazul.pe`, sin pagar hosting.
