'use strict';
// npm run respaldo: copia de seguridad de las dos bases a respaldos/ (fuera de git).
//   PostgreSQL: pg_dump -Fc con el rol dueño (sst_propietario).
//   MongoDB:    mongodump --gzip --archive con el usuario de administración (sst_admin).
// Las credenciales se leen de .env / archivos locales y nunca se imprimen.
const fs = require('node:fs');
const path = require('node:path');
const {
  CARPETA_RESPALDOS, buscarHerramientaPg, buscarHerramientaMongo, exigirHerramienta, datosPostgres, versionMayorPg,
  datosMongo, uriMongoAdmin, ejecutar, conArchivoConfigMongo, argumentosMongo, sellarFecha, opcionesSslPg,
} = require('./comun');

const AYUDA_MONGO = 'Instala "MongoDB Database Tools" (https://www.mongodb.com/try/download/database-tools) y agrega su carpeta bin al PATH, o define SST_MONGO_TOOLS_BIN. No se usa ninguna alternativa.';

async function respaldar() {
  if (!process.env.SST_PG_PROPIETARIO_URL) throw new Error('Falta SST_PG_PROPIETARIO_URL en .env.');
  const version = await versionMayorPg(process.env.SST_PG_PROPIETARIO_URL);
  const pgDump = exigirHerramienta(buscarHerramientaPg('pg_dump', version), 'pg_dump', 'Instala las herramientas cliente de PostgreSQL o define SST_PG_BIN.');
  const mongodump = exigirHerramienta(buscarHerramientaMongo('mongodump'), 'mongodump', AYUDA_MONGO);
  const pg = datosPostgres(process.env.SST_PG_PROPIETARIO_URL);
  const mongo = datosMongo(uriMongoAdmin());
  const baseMongo = process.env.SST_MONGO_BASE || 'sst_kotoduo';

  const sello = sellarFecha();
  fs.mkdirSync(CARPETA_RESPALDOS, { recursive: true });
  const archivoPg = path.join(CARPETA_RESPALDOS, `postgres_${pg.base}_${sello}.dump`);
  const archivoMongo = path.join(CARPETA_RESPALDOS, `mongo_${baseMongo}_${sello}.archive.gz`);

  const inicio = Date.now();
  console.log('Respaldo de PostgreSQL (pg_dump -Fc)...');
  await ejecutar(pgDump, ['-Fc', '-h', pg.host, '-p', pg.puerto, '-U', pg.usuario, '-d', pg.base, '-f', archivoPg],
    { entorno: { PGPASSWORD: pg.clave, ...opcionesSslPg().entorno }, secretos: [pg.clave] });
  console.log(`  listo: ${path.basename(archivoPg)} (${fs.statSync(archivoPg).size} bytes)`);

  console.log('Respaldo de MongoDB (mongodump --gzip --archive)...');
  await conArchivoConfigMongo(mongo, (config) => ejecutar(mongodump,
    [...argumentosMongo(mongo, config), '--db', baseMongo, '--gzip', `--archive=${archivoMongo}`],
    { secretos: [mongo.clave] }));
  console.log(`  listo: ${path.basename(archivoMongo)} (${fs.statSync(archivoMongo).size} bytes)`);

  // Despliegue en AWS (prompt 2, 04-12-2026): sin SST_RESPALDO_S3, todo sigue como siempre (solo
  // queda en respaldos/, como en desarrollo local). Con la variable, sube ambos archivos al bucket
  // con "aws s3 cp", usando las credenciales del rol de la instancia EC2 (sin claves en el servidor).
  if (process.env.SST_RESPALDO_S3) {
    const bucket = process.env.SST_RESPALDO_S3;
    console.log(`Subiendo a s3://${bucket}/ ...`);
    for (const archivo of [archivoPg, archivoMongo]) {
      await ejecutar('aws', ['s3', 'cp', archivo, `s3://${bucket}/${path.basename(archivo)}`]);
      console.log(`  subido: ${path.basename(archivo)}`);
    }
  }

  console.log(`Respaldo completo en ${((Date.now() - inicio) / 1000).toFixed(1)} s. Carpeta: respaldos/`);
}

respaldar().catch((err) => { console.error('El respaldo falló:', err.message); process.exit(1); });
