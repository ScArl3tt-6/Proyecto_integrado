'use strict';
// DEF-60: scripts/db/crear-base-postgres.js olvidó incluir "restablecimiento_contrasena" en la
// lista de tablas con lectura y escritura para sst_app (el rol con el que corre la aplicación).
// Una base ya creada con ese olvido (como la RDS real de AWS, creada el 04-12-2026) queda con la
// tabla pero sin el permiso: la aplicación nunca puede generar ni consumir un enlace de primer
// acceso o de restablecimiento ("permission denied for table restablecimiento_contrasena"), aunque
// las pruebas automáticas nunca lo detectan (corren como sst_propietario, el dueño del esquema).
// Ejecutado a mano con "npm run db:corregir-permisos-restablecimiento", usa sst_propietario.
// Idempotente: GRANT no falla ni cambia nada si el permiso ya estaba.
const fs = require('node:fs');
const { Client } = require('pg');
const { cargarEnv } = require('../cargarEnv');

cargarEnv();

// Mismo criterio que src/db/postgres.js: sin SST_PG_SSL=1 (desarrollo local), se conecta igual que
// siempre; con SST_PG_SSL=1 (RDS), TLS con verificación completa contra SST_PG_CA.
function opcionesSsl() {
  if (process.env.SST_PG_SSL !== '1') return undefined;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- SST_PG_CA es config del servidor, no una entrada del usuario
  return { ca: fs.readFileSync(process.env.SST_PG_CA, 'utf8'), rejectUnauthorized: true };
}

async function principal() {
  const pg = new Client({ connectionString: process.env.SST_PG_PROPIETARIO_URL, ssl: opcionesSsl() });
  await pg.connect();
  await pg.query('GRANT SELECT, INSERT, UPDATE ON restablecimiento_contrasena TO sst_app');
  console.log('Permisos de "sst_app" sobre "restablecimiento_contrasena" listos.');
  await pg.end();
}

principal().catch((err) => {
  console.error('No fue posible aplicar la corrección:', err.message);
  process.exit(1);
});
