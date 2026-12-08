const cloudinary = require('cloudinary').v2;

let _configurado = false;
function configurar() {
  if (_configurado) return;
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD,
    api_key: process.env.CLOUDINARY_KEY,
    api_secret: process.env.CLOUDINARY_SECRET,
  });
  _configurado = true;
}

const FIRMAS = [
  { tipo: 'image/jpeg', ext: '.jpg', ok: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { tipo: 'image/png', ext: '.png', ok: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { tipo: 'image/webp', ext: '.webp', ok: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
];

const MAX_IMAGEN = 5 * 1024 * 1024;

function validar(dataUrl) {
  const m = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return { error: 'Formato de foto no válido (usa JPG, PNG o WebP)' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_IMAGEN) return { error: 'Una foto supera los 5 MB' };
  const firma = FIRMAS.find((f) => f.ok(buf));
  if (!firma) return { error: 'El archivo no es una imagen válida' };
  return { buf, ext: firma.ext, tipo: firma.tipo };
}

async function subir(dataUrl, id) {
  const r = validar(dataUrl);
  if (r.error) throw Object.assign(new Error(r.error), { status: 400 });
  configurar();
  const resultado = await cloudinary.uploader.upload(dataUrl, {
    folder: 'optica-azul',
    public_id: `${id}-${Date.now().toString(36)}`,
    overwrite: false,
    resource_type: 'image',
  });
  return resultado.secure_url;
}

async function borrar(url) {
  if (!url || !url.includes('cloudinary.com')) return;
  configurar();
  const partes = url.split('/');
  const carpeta = partes[partes.length - 2];
  const archivo = partes[partes.length - 1].replace(/\.[^.]+$/, '');
  const publicId = `${carpeta}/${archivo}`;
  await cloudinary.uploader.destroy(publicId).catch(() => {});
}

module.exports = { subir, borrar, validar };
