const fs = require('node:fs');
const path = require('node:path');

module.exports = function handler(req, res) {
  try {
    const script = fs.readFileSync(path.join(__dirname, '..', 'instalar-remoto.ps1'), 'utf-8');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.status(200).end(script);
  } catch {
    res.status(500).end('Error interno');
  }
};
