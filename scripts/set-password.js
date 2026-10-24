// Cambia la contraseña de un panel desde la terminal.
// Uso:
//   npm run clave -- "nueva-clave"                 (panel de gerencia)
//   npm run clave -- --programador "nueva-clave"   (panel del programador)

const args = process.argv.slice(2);
const rol = args.includes('--programador') ? 'dev' : 'admin';
const clave = args.filter((a) => !a.startsWith('--'))[0];

const seg = require('../server/seguridad');
const problema = seg.validarNuevaClave(clave);
if (problema) {
  console.error(problema);
  console.error('Uso: npm run clave -- [--programador] "tu-clave"');
  process.exit(1);
}
seg.guardarClave(rol, clave, false);
console.log(`Contraseña del panel ${rol === 'admin' ? 'de gerencia' : 'del programador'} guardada.`);
process.exit(0);
