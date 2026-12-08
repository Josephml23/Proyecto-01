const { inicializarSchema, uno } = require('./_lib/turso');

module.exports = async function handler(req, res) {
  let ok = true;
  try {
    await inicializarSchema();
    await uno('SELECT 1');
  } catch {
    ok = false;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(ok ? 200 : 503).json({ ok, entorno: 'vercel' });
};
