const { inicializarSchema, uno } = require('./_lib/turso');

function escapeHtml(v) {
  return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

module.exports = async function handler(req, res) {
  try {
    await inicializarSchema();
    const id = new URL(req.url, `https://${req.headers.host}`).searchParams.get('id');
    if (!id) { res.writeHead(302, { Location: '/#catalogo' }); return res.end(); }

    const p = await uno('SELECT * FROM productos_publicos WHERE id = ?', [id]);
    if (!p) { res.writeHead(302, { Location: '/#catalogo' }); return res.end(); }

    const imagenes = JSON.parse(p.imagenes);
    const origen = `https://${req.headers.host}`;
    const destino = `/#modelo/${encodeURIComponent(p.id)}`;
    const titulo = `${p.nombre} · ${p.marca} | Óptica Azul`;
    const desc = p.descripcion || 'Modelo en exhibición en Óptica Azul. Consulta disponibilidad por WhatsApp.';
    const imgUrl = imagenes[0] || '';
    const tipo = /\.png$/i.test(imgUrl) ? 'image/png' : /\.webp$/i.test(imgUrl) ? 'image/webp' : 'image/jpeg';

    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(titulo)}</title><meta name="description" content="${escapeHtml(desc)}"><meta property="og:type" content="product"><meta property="og:site_name" content="Óptica Azul"><meta property="og:title" content="${escapeHtml(titulo)}"><meta property="og:description" content="${escapeHtml(desc)}"><meta property="og:url" content="${escapeHtml(origen + '/modelo/' + p.id)}"><meta property="og:image" content="${escapeHtml(imgUrl)}"><meta property="og:image:type" content="${tipo}"><meta property="og:image:alt" content="${escapeHtml(p.nombre + ' de ' + p.marca)}"><meta name="twitter:card" content="summary_large_image"><meta http-equiv="refresh" content="0; url=${escapeHtml(destino)}"><link rel="canonical" href="${escapeHtml(origen + '/modelo/' + p.id)}"></head><body><p><a href="${escapeHtml(destino)}">Ver ${escapeHtml(p.nombre)} en Óptica Azul</a></p></body></html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300');
    res.status(200).end(html);
  } catch (err) {
    console.error(err);
    res.writeHead(302, { Location: '/#catalogo' });
    res.end();
  }
};
