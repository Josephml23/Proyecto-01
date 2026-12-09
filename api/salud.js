const { inicializarSchema, uno } = require('./_lib/turso');

module.exports = async function handler(req, res) {
  let ok = true;
  let error = null;
  try {
    await inicializarSchema();
    await uno('SELECT 1');
  } catch (e) {
    ok = false;
    error = e.message;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const body = { ok, entorno: 'vercel' };
  if (error) body.error = error;
  res.status(ok ? 200 : 503).json(body);
};
