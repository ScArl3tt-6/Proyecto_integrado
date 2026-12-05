'use strict';
// Al agregar la tabla "restablecimiento_contrasena" (src/db/esquema.sql) para el restablecimiento
// de contraseña por enlace (Funcionalidad 4), una base que ya existía desde antes de esta
// funcionalidad se queda sin ella: crear-base-postgres.js solo aplica esquema.sql completo la
// primera vez (cuando la tabla "trabajo" todavía no existe). Este script, ejecutado a mano con
// "npm run db:agregar-restablecimiento", usa sst_propietario (dueño del esquema) para crearla en
// una base que ya existe. Es idempotente: no hace nada si la tabla ya está.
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
  await pg.query(`
    CREATE TABLE IF NOT EXISTS restablecimiento_contrasena (
      id_restablecimiento  UUID PRIMARY KEY,
      id_usuario           INTEGER NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE,
      hash_token           CHAR(64) NOT NULL UNIQUE,
      expira_en            TIMESTAMPTZ NOT NULL,
      usado                BOOLEAN NOT NULL DEFAULT FALSE,
      creado_por           INTEGER NOT NULL REFERENCES usuario(id_usuario),
      creado_en            TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  // DEF-60: crear la tabla no basta si sst_app (con quien corre la aplicación) nunca recibe
  // permisos sobre ella; GRANT es seguro de repetir (no falla ni cambia nada si ya estaba).
  await pg.query('GRANT SELECT, INSERT, UPDATE ON restablecimiento_contrasena TO sst_app');
  console.log('Tabla "restablecimiento_contrasena" y permisos de "sst_app" listos.');
  await pg.end();
}

principal().catch((err) => {
  console.error('No fue posible aplicar la migración:', err.message);
  process.exit(1);
});
