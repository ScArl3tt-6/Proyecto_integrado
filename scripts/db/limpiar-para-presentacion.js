'use strict';
// npm run demo:limpiar (Tarea 3, 11-12-2026): deja la base lista para presentarle el sistema al
// cliente — SOLO las seis cuentas de demostración (`scripts/sembrar-demo.js`), sin ningún trabajo,
// diseño, propuesta, archivo ni evento de la Bitácora. Pensado para repetirse antes de cada
// presentación (ver docs/ADMINISTRACION_DEL_SISTEMA.md).
//
// Qué borra: todo lo que depende de un trabajo (aprobacion_diseno, diseno, etapa_trabajo,
// trabajo_material por CASCADE, trabajo), todas las sesiones y todos los enlaces de
// restablecimiento (de cualquier cuenta), y cualquier cuenta de usuario.usuario cuyo correo NO sea
// una de las seis de demostración — con eso se van también las cuentas reales de Administración
// creadas para el equipo (@inacapmail.cl) y cualquier otra cuenta de prueba que haya quedado. En
// MongoDB: propuestas_diseno, bitacora_eventos y los archivos de GridFS (disenos.files/.chunks),
// completos (misma idea que scripts/db/mongo-limpiar-demo.js, reescrita aquí porque ese script se
// niega a correr con NODE_ENV=production, a propósito, y este SÍ está pensado para el servidor
// real).
//
// Qué NO toca: los catálogos (rol, area, tipo_trabajo, etapa_plantilla, material), el esquema, y
// de las seis cuentas de demostración, su contraseña y su secreto MFA (solo se reinician
// intentos_fallidos y bloqueado_hasta). El modo demostración (SST_MODO_DEMO) no se toca: si estaba
// encendido, sigue encendido.
//
// Por lo destructivo que es (borra TODOS los trabajos reales), exige "--si" para correr.
const { Client } = require('pg');
const { MongoClient } = require('mongodb');
const { cargarEnv } = require('../cargarEnv');

cargarEnv();

const CORREOS_DEMO = [
  'koto@kotoduo.test', 'marcela@kotoduo.test', 'valentina@kotoduo.test',
  'jorge@kotoduo.test', 'luis@kotoduo.test', 'camila@kotoduo.test',
];
const COLECCIONES_MONGO = ['propuestas_diseno', 'bitacora_eventos', 'disenos.files', 'disenos.chunks'];

function opcionesSslPg() {
  if (process.env.SST_PG_SSL !== '1') return undefined;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- SST_PG_CA es config del servidor, no una entrada del usuario
  return { ca: require('node:fs').readFileSync(process.env.SST_PG_CA, 'utf8'), rejectUnauthorized: true };
}

async function conteosPostgres(pg) {
  const { rows: [{ n: cuentas }] } = await pg.query('SELECT count(*) AS n FROM usuario');
  const { rows: [{ n: cuentasNoDemo }] } = await pg.query('SELECT count(*) AS n FROM usuario WHERE correo <> ALL($1)', [CORREOS_DEMO]);
  const { rows: [{ n: trabajos }] } = await pg.query('SELECT count(*) AS n FROM trabajo');
  const { rows: [{ n: disenos }] } = await pg.query('SELECT count(*) AS n FROM diseno');
  const { rows: [{ n: sesiones }] } = await pg.query('SELECT count(*) AS n FROM sesion');
  const { rows: [{ n: restablecimientos }] } = await pg.query('SELECT count(*) AS n FROM restablecimiento_contrasena');
  return { cuentas: Number(cuentas), cuentasNoDemo: Number(cuentasNoDemo), trabajos: Number(trabajos), disenos: Number(disenos), sesiones: Number(sesiones), restablecimientos: Number(restablecimientos) };
}

async function conteosMongo(db) {
  const resultado = {};
  for (const coleccion of COLECCIONES_MONGO) {
    const existe = await db.listCollections({ name: coleccion }, { nameOnly: true }).hasNext();
    resultado[coleccion] = existe ? await db.collection(coleccion).countDocuments() : 0;
  }
  return resultado;
}

function imprimirConteos(titulo, pg, mongo) {
  console.log(`${titulo}:`);
  console.log(`  usuario: ${pg.cuentas} (de las cuales NO son de demostración: ${pg.cuentasNoDemo})`);
  console.log(`  trabajo: ${pg.trabajos}  ·  diseno: ${pg.disenos}  ·  sesion: ${pg.sesiones}  ·  restablecimiento_contrasena: ${pg.restablecimientos}`);
  for (const [coleccion, n] of Object.entries(mongo)) console.log(`  ${coleccion} (MongoDB): ${n}`);
}

async function principal() {
  if (!process.argv.includes('--si')) {
    console.error('Esto borra TODOS los trabajos, diseños, propuestas, archivos y eventos de la');
    console.error('Bitácora, y cualquier cuenta que no sea una de las seis de demostración. Antes de');
    console.error('correrlo, asegúrate de tener un respaldo reciente ("npm run respaldo"). Si estás segura:');
    console.error('  npm run demo:limpiar -- --si');
    process.exit(1);
  }

  const pg = new Client({ connectionString: process.env.SST_PG_PROPIETARIO_URL, ssl: opcionesSslPg() });
  await pg.connect();
  const mongoCliente = new MongoClient(process.env.SST_MONGO_URI, { serverSelectionTimeoutMS: 4000 });
  await mongoCliente.connect();
  const db = mongoCliente.db(process.env.SST_MONGO_BASE || 'sst_kotoduo');

  try {
    const antesPg = await conteosPostgres(pg);
    const antesMongo = await conteosMongo(db);
    imprimirConteos('Antes de limpiar', antesPg, antesMongo);

    await pg.query('BEGIN');
    try {
      await pg.query('DELETE FROM aprobacion_diseno');
      await pg.query('DELETE FROM diseno');
      await pg.query('DELETE FROM etapa_trabajo');
      await pg.query('DELETE FROM trabajo'); // trabajo_material se borra solo, por CASCADE
      await pg.query('DELETE FROM restablecimiento_contrasena'); // antes de borrar usuario: creado_por es NOT NULL sin CASCADE
      await pg.query('DELETE FROM sesion');
      await pg.query('DELETE FROM usuario WHERE correo <> ALL($1)', [CORREOS_DEMO]);
      await pg.query('UPDATE usuario SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE correo = ANY($1)', [CORREOS_DEMO]);
      await pg.query('COMMIT');
    } catch (err) {
      await pg.query('ROLLBACK');
      throw err;
    }

    for (const coleccion of COLECCIONES_MONGO) {
      const existe = await db.listCollections({ name: coleccion }, { nameOnly: true }).hasNext();
      if (existe) await db.collection(coleccion).deleteMany({});
    }

    const despuesPg = await conteosPostgres(pg);
    const despuesMongo = await conteosMongo(db);
    console.log('');
    imprimirConteos('Después de limpiar', despuesPg, despuesMongo);

    const limpio = despuesPg.cuentasNoDemo === 0 && despuesPg.cuentas === CORREOS_DEMO.length
      && despuesPg.trabajos === 0 && despuesPg.disenos === 0 && despuesPg.sesiones === 0 && despuesPg.restablecimientos === 0
      && Object.values(despuesMongo).every((n) => n === 0);
    console.log(`\n${limpio ? 'Listo' : 'ATENCIÓN'}: ${limpio ? 'quedaron solo las seis cuentas de demostración, sin datos de trabajo.' : 'los conteos de después no son los esperados; revisa arriba.'}`);
    if (!limpio) process.exitCode = 1;
  } finally {
    await pg.end();
    await mongoCliente.close();
  }
}

principal().catch((err) => { console.error('No fue posible limpiar la base para la presentación:', err.message); process.exit(1); });
