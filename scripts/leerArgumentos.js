'use strict';
// Lector mínimo de argumentos "--clave valor" / "--clave=valor" para los scripts de consola de
// PARTE 2 (admin:crear, admin:enlace). Sin dependencias nuevas, a propósito, igual que cargarEnv.
function leerArgumentos(argv, permitidos) {
  const datos = {};
  for (let i = 0; i < argv.length; i += 1) {
    const actual = argv[i];
    if (!actual.startsWith('--')) continue;
    const [clave, valorEnLinea] = actual.slice(2).split(/=(.*)/s);
    if (!permitidos.includes(clave)) throw new Error(`Parámetro desconocido: --${clave}`);
    if (valorEnLinea !== undefined) { datos[clave] = valorEnLinea; continue; }
    const siguiente = argv[i + 1];
    if (siguiente === undefined || siguiente.startsWith('--')) throw new Error(`Falta el valor de --${clave}`);
    datos[clave] = siguiente;
    i += 1;
  }
  return datos;
}

module.exports = { leerArgumentos };
