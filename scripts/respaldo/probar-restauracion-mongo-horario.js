'use strict';
// npm run respaldo:probar-mongo-horario (Tarea 2c, 11-12-2026): descarga de S3 el ÚLTIMO respaldo
// HORARIO de MongoDB (mongo-horario/), lo restaura en una base temporal (sst_restauracion_horario,
// nunca la real), compara conteos de colecciones contra la base real y mide el tiempo. Modelado en
// "respaldo:probar" (probar-restauracion.js), pero solo para MongoDB: el respaldo horario es solo
// de MongoDB (ver respaldar-mongo-horario.js), así que no hay un pg_dump con el mismo sello para
// probar junto.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MongoClient } = require('mongodb');
const {
  buscarHerramientaMongo, exigirHerramienta, datosMongo, uriMongoAdmin, ejecutar, conArchivoConfigMongo, argumentosMongo,
} = require('./comun');

const BASE_TEMPORAL = 'sst_restauracion_horario';

async function ultimoRespaldoS3(bucket) {
  const salida = await ejecutar('aws', ['s3', 'ls', `s3://${bucket}/mongo-horario/`]);
  const nombres = salida.split('\n').map((l) => l.trim().split(/\s+/).pop()).filter((n) => n && n.endsWith('.archive.gz')).sort();
  if (!nombres.length) throw new Error(`No hay respaldos horarios en s3://${bucket}/mongo-horario/.`);
  return nombres[nombres.length - 1];
}

async function probar() {
  if (!process.env.SST_RESPALDO_S3) throw new Error('Falta SST_RESPALDO_S3 en .env: el respaldo horario solo se guarda en S3.');
  const bucket = process.env.SST_RESPALDO_S3;
  const mongorestore = exigirHerramienta(buscarHerramientaMongo('mongorestore'), 'mongorestore', 'Instala "MongoDB Database Tools" y agrega su carpeta bin al PATH, o define SST_MONGO_TOOLS_BIN.');
  const baseMongoReal = process.env.SST_MONGO_BASE || 'sst_kotoduo';
  if (BASE_TEMPORAL === baseMongoReal) throw new Error(`Por seguridad, la base temporal "${BASE_TEMPORAL}" no puede coincidir con la real.`);
  const mongo = datosMongo(uriMongoAdmin());

  const nombre = await ultimoRespaldoS3(bucket);
  const local = path.join(os.tmpdir(), `sst-probar-horario-${process.pid}-${nombre}`);

  let admin = null;
  let falloPrincipal = null;
  const resultado = { respaldo: nombre, documentos: {}, originales: {} };
  const tiempos = {};
  const COLECCIONES = ['propuestas_diseno', 'bitacora_eventos', 'disenos.files', 'disenos.chunks'];

  try {
    let t = Date.now();
    console.log(`Descargando s3://${bucket}/mongo-horario/${nombre} ...`);
    await ejecutar('aws', ['s3', 'cp', `s3://${bucket}/mongo-horario/${nombre}`, local]);
    tiempos.descarga = Date.now() - t;

    admin = new MongoClient(uriMongoAdmin(), { serverSelectionTimeoutMS: 3000 });
    await admin.connect();
    await admin.db(BASE_TEMPORAL).dropDatabase();

    t = Date.now();
    await conArchivoConfigMongo(mongo, (config) => ejecutar(mongorestore,
      [...argumentosMongo(mongo, config), '--gzip', `--archive=${local}`, '--bypassDocumentValidation',
        '--nsFrom', `${baseMongoReal}.*`, '--nsTo', `${BASE_TEMPORAL}.*`],
      { secretos: [mongo.clave] }));
    tiempos.restauracion = Date.now() - t;

    const restaurada = admin.db(BASE_TEMPORAL);
    const original = admin.db(baseMongoReal);
    for (const coleccion of COLECCIONES) {
      resultado.documentos[coleccion] = await restaurada.collection(coleccion).countDocuments();
      resultado.originales[coleccion] = await original.collection(coleccion).countDocuments();
    }
  } catch (err) {
    falloPrincipal = err;
  } finally {
    try { if (admin) await admin.db(BASE_TEMPORAL).dropDatabase(); } catch (e) { console.error('No se pudo borrar la base temporal:', e.message); }
    try { if (admin) await admin.close(); } catch { /* ya cerrada */ }
    try { fs.rmSync(local, { force: true }); } catch { /* no quedó archivo */ }
  }
  if (falloPrincipal) throw falloPrincipal;

  console.log(`Respaldo horario probado: ${resultado.respaldo}`);
  console.log('Documentos por colección (base temporal restaurada vs. base real AHORA):');
  for (const [coleccion, n] of Object.entries(resultado.documentos)) {
    console.log(`  ${coleccion}: ${n} (en la base real: ${resultado.originales[coleccion]})`);
  }
  console.log(`Tiempos: descarga de S3 ${tiempos.descarga} ms; mongorestore ${tiempos.restauracion} ms; total ${tiempos.descarga + tiempos.restauracion} ms.`);
  console.log(`Base temporal "${BASE_TEMPORAL}" eliminada.`);
}

probar().catch((err) => { console.error('La prueba de restauración del respaldo horario falló:', err.message); process.exit(1); });
