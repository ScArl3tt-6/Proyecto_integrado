'use strict';
// Hallazgo del Informe 3 / pruebas manuales (21-11-2026): "mfa_secreto" se guardaba en claro.
// Este script, ejecutado a mano con "npm run db:cifrar-mfa", en una base que ya existe:
//   1. Agranda la columna (el secreto cifrado ocupa más que el secreto en claro).
//   2. Genera SST_MFA_CLAVE en .env si todavía no existe (nunca se sube al repositorio).
//   3. Cifra, con esa clave, cualquier secreto que todavía esté en claro (detectado por su propio
//      formato: un secreto TOTP en claro es siempre base32 de 32 caracteres; uno ya cifrado es
//      base64 de otro largo, así que nunca se confunden entre sí — es idempotente, no vuelve a
//      cifrar lo que ya está cifrado).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Client } = require('pg');
const { cargarEnv } = require('../cargarEnv');
const { crearCifradoMfa } = require('../../src/dominio/cifradoMfa');

cargarEnv();

const RUTA_ENV = path.join(__dirname, '..', '..', '.env');
const SECRETO_EN_CLARO = /^[A-Z2-7]{32}$/;

function asegurarClaveMfa() {
  if (process.env.SST_MFA_CLAVE) return false;
  const clave = crypto.randomBytes(32).toString('base64');
  const lineasPrevias = fs.existsSync(RUTA_ENV) ? fs.readFileSync(RUTA_ENV, 'utf8').split('\n').filter((l) => l.trim()) : [];
  fs.writeFileSync(RUTA_ENV, [...lineasPrevias, `SST_MFA_CLAVE=${clave}`, ''].join('\n'), 'utf8');
  process.env.SST_MFA_CLAVE = clave;
  console.log('Se generó SST_MFA_CLAVE en .env (no se sube al repositorio).');
  return true;
}

async function principal() {
  asegurarClaveMfa();
  const { cifrarSecretoMfa } = crearCifradoMfa(process.env.SST_MFA_CLAVE);
  const pg = new Client({ connectionString: process.env.SST_PG_PROPIETARIO_URL });
  await pg.connect();

  await pg.query('ALTER TABLE usuario ALTER COLUMN mfa_secreto TYPE VARCHAR(255)');
  console.log('Columna "mfa_secreto" ampliada a VARCHAR(255).');

  const { rows } = await pg.query('SELECT id_usuario, mfa_secreto FROM usuario WHERE mfa_secreto IS NOT NULL');
  const enClaro = rows.filter((r) => SECRETO_EN_CLARO.test(r.mfa_secreto));
  for (const fila of enClaro) {
    await pg.query('UPDATE usuario SET mfa_secreto = $1 WHERE id_usuario = $2', [cifrarSecretoMfa(fila.mfa_secreto), fila.id_usuario]);
  }
  console.log(`${enClaro.length} secreto(s) MFA en claro, cifrado(s) ahora. ${rows.length - enClaro.length} ya estaban cifrados.`);
  await pg.end();
}

principal().catch((err) => {
  console.error('No fue posible aplicar la migración:', err.message);
  process.exit(1);
});
