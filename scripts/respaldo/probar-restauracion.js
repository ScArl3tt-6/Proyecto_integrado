'use strict';
// npm run respaldo:probar: restaura el ÚLTIMO respaldo de respaldos/ en bases temporales
// (sst_restauracion, nunca sobre las reales), verifica que los datos y el vínculo de un diseño
// sobrevivieron, mide el tiempo y borra las bases temporales aunque algo falle.
//   PostgreSQL: pg_restore con el rol de pruebas (tiene CREATEDB), sin dueños ni permisos originales.
//   MongoDB:    mongorestore con el usuario de administración, renombrando sst_kotoduo -> sst_restauracion.
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const { MongoClient, ObjectId } = require('mongodb');
const {
  CARPETA_RESPALDOS, buscarHerramientaPg, buscarHerramientaMongo, exigirHerramienta, datosPostgres, versionMayorPg,
  datosMongo, uriMongoAdmin, ejecutar, conArchivoConfigMongo, argumentosMongo, opcionesSslPg,
} = require('./comun');

const BASE_TEMPORAL = 'sst_restauracion';
const TABLAS = ['rol', 'area', 'usuario', 'sesion', 'tipo_trabajo', 'etapa_plantilla', 'trabajo',
  'etapa_trabajo', 'diseno', 'aprobacion_diseno', 'material', 'trabajo_material'];
const COLECCIONES = ['propuestas_diseno', 'bitacora_eventos', 'disenos.files', 'disenos.chunks'];

function ultimoRespaldo() {
  if (!fs.existsSync(CARPETA_RESPALDOS)) throw new Error('No existe la carpeta respaldos/. Ejecuta primero "npm run respaldo".');
  const archivos = fs.readdirSync(CARPETA_RESPALDOS);
  const dumps = archivos.filter((a) => /^postgres_.+\.dump$/.test(a)).sort();
  if (!dumps.length) throw new Error('No hay respaldos de PostgreSQL en respaldos/.');
  const pg = dumps[dumps.length - 1];
  const sello = pg.match(/_(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})\.dump$/)[1];
  const mongo = archivos.find((a) => a.startsWith('mongo_') && a.endsWith(`_${sello}.archive.gz`));
  if (!mongo) throw new Error(`Falta el respaldo de MongoDB del mismo momento (${sello}).`);
  return { sello, pg: path.join(CARPETA_RESPALDOS, pg), mongo: path.join(CARPETA_RESPALDOS, mongo) };
}

function urlConBase(url, base) {
  const u = new URL(url);
  u.pathname = `/${base}`;
  return u.toString();
}

async function probar() {
  if (!process.env.SST_PG_PRUEBAS_URL) throw new Error('Falta SST_PG_PRUEBAS_URL en .env.');
  const pgRestore = exigirHerramienta(buscarHerramientaPg('pg_restore', await versionMayorPg(process.env.SST_PG_PRUEBAS_URL)), 'pg_restore', 'Instala las herramientas cliente de PostgreSQL o define SST_PG_BIN.');
  const mongorestore = exigirHerramienta(buscarHerramientaMongo('mongorestore'), 'mongorestore', 'Instala "MongoDB Database Tools" y agrega su carpeta bin al PATH, o define SST_MONGO_TOOLS_BIN.');
  if (!process.env.SST_PG_PRUEBAS_URL) throw new Error('Falta SST_PG_PRUEBAS_URL en .env.');
  const baseMongoReal = process.env.SST_MONGO_BASE || 'sst_kotoduo';
  if ([baseMongoReal, datosPostgres(process.env.SST_PG_PROPIETARIO_URL || process.env.SST_PG_PRUEBAS_URL).base].includes(BASE_TEMPORAL)) {
    throw new Error(`Por seguridad, la base temporal "${BASE_TEMPORAL}" no puede coincidir con una base real.`);
  }

  const respaldo = ultimoRespaldo();
  const pg = datosPostgres(process.env.SST_PG_PRUEBAS_URL);
  const mongo = datosMongo(uriMongoAdmin());
  const resultado = { respaldo: respaldo.sello, filas: {}, documentos: {}, originales: {}, vinculo: null };
  const tiempos = {};
  let adminPg = null;
  let adminMongo = null;
  let falloPrincipal = null;

  try {
    adminPg = new Client({ connectionString: process.env.SST_PG_PRUEBAS_URL, ssl: opcionesSslPg().cliente });
    await adminPg.connect();
    adminMongo = new MongoClient(uriMongoAdmin(), { serverSelectionTimeoutMS: 3000 });
    await adminMongo.connect();

    // Si una ejecución anterior quedó a medias, se limpia antes de empezar (solo la base temporal).
    await adminPg.query(`DROP DATABASE IF EXISTS ${BASE_TEMPORAL}`);
    await adminMongo.db(BASE_TEMPORAL).dropDatabase();

    let t = Date.now();
    await adminPg.query(`CREATE DATABASE ${BASE_TEMPORAL}`);
    await ejecutar(pgRestore, ['--no-owner', '--no-acl', '-h', pg.host, '-p', pg.puerto, '-U', pg.usuario, '-d', BASE_TEMPORAL, respaldo.pg],
      { entorno: { PGPASSWORD: pg.clave, ...opcionesSslPg().entorno }, secretos: [pg.clave] });
    tiempos.postgres = Date.now() - t;

    t = Date.now();
    await conArchivoConfigMongo(mongo, (config) => ejecutar(mongorestore,
      [...argumentosMongo(mongo, config), '--gzip', `--archive=${respaldo.mongo}`,
        // El respaldo debe volver idéntico al original, incluso si trae documentos anteriores al validador
        // actual (propuestas sin archivoId, de antes de GridFS): sin esto mongorestore los descarta.
        '--bypassDocumentValidation',
        '--nsFrom', `${baseMongoReal}.*`, '--nsTo', `${BASE_TEMPORAL}.*`],
      { secretos: [mongo.clave] }));
    tiempos.mongo = Date.now() - t;

    const restaurada = new Client({ connectionString: urlConBase(process.env.SST_PG_PRUEBAS_URL, BASE_TEMPORAL), ssl: opcionesSslPg().cliente });
    await restaurada.connect();
    try {
      for (const tabla of TABLAS) {
        resultado.filas[tabla] = Number((await restaurada.query(`SELECT count(*) AS n FROM ${tabla}`)).rows[0].n);
      }
      const dbMongo = adminMongo.db(BASE_TEMPORAL);
      for (const coleccion of COLECCIONES) resultado.documentos[coleccion] = await dbMongo.collection(coleccion).countDocuments();

      // Lo mismo, contado en la base real en este momento: la restauración debe traer todo.
      const dbOriginal = adminMongo.db(baseMongoReal);
      for (const coleccion of COLECCIONES) resultado.originales[coleccion] = await dbOriginal.collection(coleccion).countDocuments();

      // Vínculo de CADA diseño: diseno.ref_documento -> propuestas_diseno._id -> archivos[].archivoId -> disenos.files._id
      const disenos = (await restaurada.query('SELECT id_diseno, ref_documento FROM diseno ORDER BY id_diseno')).rows;
      if (!disenos.length) {
        resultado.vinculo = { comprobado: false, motivo: 'No hay diseños en el respaldo; no se puede comprobar el vínculo.' };
      } else {
        const v = { comprobado: true, total: disenos.length, sinPropuesta: [], sinArchivoRegistrado: [], archivoFaltante: [], conArchivo: 0, bytes: 0 };
        for (const diseno of disenos) {
          const propuesta = await dbMongo.collection('propuestas_diseno').findOne({ _id: new ObjectId(diseno.ref_documento) });
          if (!propuesta) { v.sinPropuesta.push(diseno.id_diseno); continue; }
          const ids = (propuesta.archivos || []).map((a) => a.archivoId).filter(Boolean);
          if (!ids.length) { v.sinArchivoRegistrado.push(diseno.id_diseno); continue; }
          let completo = true;
          for (const archivoId of ids) {
            const archivo = await dbMongo.collection('disenos.files').findOne({ _id: new ObjectId(archivoId) });
            if (archivo) v.bytes += archivo.length; else completo = false;
          }
          if (completo) v.conArchivo += 1; else v.archivoFaltante.push(diseno.id_diseno);
        }
        resultado.vinculo = v;
      }
    } finally {
      await restaurada.end();
    }
  } catch (err) {
    falloPrincipal = err;
  } finally {
    // Limpieza: solo se borran las bases temporales, y siempre.
    try { if (adminPg) await adminPg.query(`DROP DATABASE IF EXISTS ${BASE_TEMPORAL}`); } catch (e) { console.error('No se pudo borrar la base PostgreSQL temporal:', e.message); }
    try { if (adminMongo) await adminMongo.db(BASE_TEMPORAL).dropDatabase(); } catch (e) { console.error('No se pudo borrar la base MongoDB temporal:', e.message); }
    try { if (adminPg) await adminPg.end(); } catch { /* conexión ya cerrada */ }
    try { if (adminMongo) await adminMongo.close(); } catch { /* conexión ya cerrada */ }
  }
  if (falloPrincipal) throw falloPrincipal;

  console.log(`Respaldo probado: ${respaldo.sello}`);
  console.log('Filas por tabla (PostgreSQL restaurado):');
  for (const [tabla, n] of Object.entries(resultado.filas)) console.log(`  ${tabla}: ${n}`);
  console.log('Documentos por colección (MongoDB restaurado):');
  let coincide = true;
  for (const [coleccion, n] of Object.entries(resultado.documentos)) {
    const original = resultado.originales[coleccion];
    if (n !== original) coincide = false;
    console.log(`  ${coleccion}: ${n} (en la base real: ${original}) ${n === original ? 'OK' : 'DIFERENTE'}`);
  }
  const v = resultado.vinculo;
  let vinculoBien = true;
  if (!v.comprobado) {
    vinculoBien = false;
    console.log(`Vínculo de los diseños: NO COMPROBADO. ${v.motivo}`);
  } else {
    vinculoBien = !v.sinPropuesta.length && !v.archivoFaltante.length;
    console.log(`Vínculo de los ${v.total} diseños (diseno.ref_documento -> propuestas_diseno -> disenos.files):`);
    console.log(`  con propuesta y archivo completo: ${v.conArchivo} (${v.bytes} bytes en GridFS)`);
    console.log(`  propuesta sin archivo registrado (anteriores a GridFS): ${v.sinArchivoRegistrado.length} [${v.sinArchivoRegistrado.join(', ')}]`);
    console.log(`  sin propuesta en MongoDB: ${v.sinPropuesta.length} [${v.sinPropuesta.join(', ')}]`);
    console.log(`  archivo registrado pero ausente en GridFS: ${v.archivoFaltante.length} [${v.archivoFaltante.join(', ')}]`);
    console.log(`  resultado: ${vinculoBien ? 'OK' : 'FALLA'}`);
  }
  console.log(`Tiempos: PostgreSQL ${tiempos.postgres} ms; MongoDB ${tiempos.mongo} ms; total ${tiempos.postgres + tiempos.mongo} ms.`);
  console.log(`Bases temporales "${BASE_TEMPORAL}" eliminadas.`);
  if (!coincide || !vinculoBien) process.exit(1);
}

probar().catch((err) => { console.error('La prueba de restauración falló:', err.message); process.exit(1); });
