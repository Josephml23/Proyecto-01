// Modo desarrollo: compila, enciende el servidor y vuelve a compilar solo
// cada vez que cambia un archivo de public/ o src/. Si cambia el servidor,
// lo reinicia. Uso: npm run dev

import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let servidor = null;
let compilando = false;
let pendiente = false;

function compilar() {
  if (compilando) { pendiente = true; return; }
  compilando = true;
  try {
    execSync('npm run -s build', { cwd: ROOT, stdio: 'inherit' });
  } catch {
    console.error('El build falló; se mantiene la versión anterior.');
  }
  compilando = false;
  if (pendiente) { pendiente = false; compilar(); }
}

function encender() {
  if (servidor) servidor.kill();
  servidor = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: ROOT, stdio: 'inherit' });
}

function vigilar(carpeta, accion) {
  let espera;
  fs.watch(path.join(ROOT, carpeta), { recursive: true }, (_evento, archivo) => {
    if (!archivo || /\.(br|gz)$/.test(archivo) || archivo.includes('app.css')) return;
    clearTimeout(espera);
    espera = setTimeout(() => {
      console.log(`Cambió ${carpeta}/${archivo}`);
      accion();
    }, 250);
  });
}

compilar();
encender();
vigilar('public', compilar);
vigilar('src', compilar);
vigilar('server', encender);

process.on('SIGINT', () => { if (servidor) servidor.kill(); process.exit(0); });
