'use strict';
// npm run respaldo:mongo-horario: respaldo SOLO de MongoDB (mongodump --gzip --archive), pensado
// para correr cada hora (Tarea 2b, 11-12-2026): la meta es no perder más de 1 hora de datos, y solo
// MongoDB lo necesitaba, porque PostgreSQL (RDS) ya tiene su propio respaldo automático con
// restauración a un punto en el tiempo de minutos de rezago (ver docs/PLAN_DE_MANTENCION.md). El
// respaldo diario combinado (`npm run respaldo`) sigue igual, sin tocarlo.
// Sube a s3://<bucket>/mongo-horario/ (con SST_RESPALDO_S3); ese prefijo tiene su propia regla de
// ciclo de vida (ver infra/aws/respaldo-s3-lifecycle.json) que lo expira a las 48 horas, así que acá
// alcanza con no dejar que la carpeta LOCAL crezca sin límite: se guardan como máximo las últimas
// SST_RESPALDO_HORARIO_RETENER copias (48 por defecto, dos días a razón de una por hora).
const fs = require('node:fs');
const path = require('node:path');
const {
  CARPETA_RESPALDOS, buscarHerramientaMongo, exigirHerramienta, datosMongo, uriMongoAdmin,
  ejecutar, conArchivoConfigMongo, argumentosMongo, sellarFecha,
} = require('./comun');

const AYUDA_MONGO = 'Instala "MongoDB Database Tools" (https://www.mongodb.com/try/download/database-tools) y agrega su carpeta bin al PATH, o define SST_MONGO_TOOLS_BIN.';
const CARPETA_HORARIO = path.join(CARPETA_RESPALDOS, 'mongo-horario');
const RETENER = Number(process.env.SST_RESPALDO_HORARIO_RETENER || 48);

function limpiarLocalesAntiguos() {
  const archivos = fs.readdirSync(CARPETA_HORARIO).filter((a) => a.endsWith('.archive.gz')).sort();
  const sobrantes = archivos.slice(0, Math.max(0, archivos.length - RETENER));
  for (const archivo of sobrantes) fs.rmSync(path.join(CARPETA_HORARIO, archivo));
  return sobrantes.length;
}

async function respaldar() {
  const mongodump = exigirHerramienta(buscarHerramientaMongo('mongodump'), 'mongodump', AYUDA_MONGO);
  const mongo = datosMongo(uriMongoAdmin());
  const baseMongo = process.env.SST_MONGO_BASE || 'sst_kotoduo';

  const sello = sellarFecha();
  fs.mkdirSync(CARPETA_HORARIO, { recursive: true });
  const archivo = path.join(CARPETA_HORARIO, `mongo_${baseMongo}_${sello}.archive.gz`);

  const inicio = Date.now();
  console.log('Respaldo horario de MongoDB (mongodump --gzip --archive)...');
  await conArchivoConfigMongo(mongo, (config) => ejecutar(mongodump,
    [...argumentosMongo(mongo, config), '--db', baseMongo, '--gzip', `--archive=${archivo}`],
    { secretos: [mongo.clave] }));
  console.log(`  listo: ${path.basename(archivo)} (${fs.statSync(archivo).size} bytes, ${Date.now() - inicio} ms)`);

  if (process.env.SST_RESPALDO_S3) {
    const bucket = process.env.SST_RESPALDO_S3;
    const destino = `mongo-horario/${path.basename(archivo)}`;
    console.log(`Subiendo a s3://${bucket}/${destino} ...`);
    await ejecutar('aws', ['s3', 'cp', archivo, `s3://${bucket}/${destino}`]);
    console.log('  subido.');
  }

  const borrados = limpiarLocalesAntiguos();
  console.log(`Respaldo horario completo en ${((Date.now() - inicio) / 1000).toFixed(1)} s. Carpeta local: ${CARPETA_HORARIO} (se conservan como máximo ${RETENER}; se borraron ${borrados} copias locales viejas).`);
}

respaldar().catch((err) => { console.error('El respaldo horario de MongoDB falló:', err.message); process.exit(1); });
