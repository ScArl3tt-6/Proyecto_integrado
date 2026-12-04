'use strict';
const crypto = require('node:crypto');
const { crearApp } = require('../../src/app');

// Despliegue en AWS (prompt 2, 04-12-2026): detrás de Nginx (y, detrás de este, API Gateway) la
// IP real del cliente llega en X-Forwarded-For; Express solo debe confiar en esa cabecera cuando
// de verdad hay un proxy delante (si no, cualquiera podría falsear su IP y saltarse el límite de
// intentos). No hace falta una base de datos real para esta prueba: ninguna fábrica de servicio
// consulta pg/mongoDb al construirse, solo al atender una solicitud.
function entornoMinimo(extra = {}) {
  return {
    puerto: 0, produccion: false, secretoJwt: crypto.randomBytes(48).toString('hex'),
    claveMfa: crypto.randomBytes(32).toString('base64'),
    minutosAcceso: 15, horasSesion: 8, intentosMaximos: 5, minutosBloqueo: 15, minutosInactividad: 30,
    minutosRestablecimiento: 30, minutosDesafioMfa: 5, limiteGeneral: 100000, urlBase: 'http://localhost:3000',
    archivoMaxMb: 15, confiarProxy: false,
    ...extra,
  };
}
const pg = {};
const mongoDb = { collection: () => ({}) };

describe('trust proxy configurable (SST_TRUST_PROXY, despliegue en AWS detrás de Nginx)', () => {
  test('por defecto (confiarProxy=false) la aplicación no confía en ningún proxy', () => {
    const { app } = crearApp({ entorno: entornoMinimo(), pg, mongoDb });
    expect(app.get('trust proxy')).toBe(false);
  });

  test('con confiarProxy=true (SST_TRUST_PROXY=1) confía en el primer proxy (Nginx)', () => {
    const { app } = crearApp({ entorno: entornoMinimo({ confiarProxy: true }), pg, mongoDb });
    expect(app.get('trust proxy')).toBe(1);
  });
});
