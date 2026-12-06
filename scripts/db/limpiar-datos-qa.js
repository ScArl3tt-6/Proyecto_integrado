'use strict';
// Limpieza de los datos de prueba del Paso 4 ("PROMPT 3"): borra, con el rol propietario de
// PostgreSQL y el usuario administrador de MongoDB (nunca a través de la aplicación, que no puede
// borrar y cuya Bitácora es de solo inserción), todo lo marcado como QA:
//   - PostgreSQL: trabajos cuya descripción empieza con "[QA] " o con "Verificacion E2E AWS"
//     (convención anterior a "[QA] ", Paso 6 del 04/05-12-2026) (y lo que depende de ellos:
//     aprobacion_diseno, diseno, etapa_trabajo; trabajo_material se borra solo, por CASCADE), y
//     usuarios desechables (correo con el prefijo "qa-" sobre "@kotoduo.test"; sesion y
//     restablecimiento_contrasena se borran solos, por CASCADE).
//   - MongoDB: documentos de propuestas_diseno y archivos de la GridFS "disenos" de esos mismos
//     trabajos, y eventos de bitacora_eventos de esos trabajos o de esos usuarios.
// Confirma al final, con las mismas consultas (repetidas después de borrar), que no queda nada.
// Ejecutar con "npm run db:limpiar-datos-qa" (ver infra/aws/limpiar-datos-qa.sh para el servidor).
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const { MongoClient } = require('mongodb');
const { cargarEnv } = require('../cargarEnv');

cargarEnv();

const PATRON_TRABAJO = '[QA] %';
// Trabajos sueltos de una verificación anterior a la convención "[QA] " (Paso 6, 04/05-12-2026):
// nunca se limpiaron porque este patrón no existía todavía. Se agregan aquí para que no haya que
// repetir una limpieza manual cada vez que aparezcan en una captura o en una revisión funcional.
const PATRON_TRABAJO_LEGADO = 'Verificacion E2E AWS%';
const PATRON_CORREO = 'qa-%@kotoduo.test';
const RUTA_CREDENCIALES_ADMIN = path.join(__dirname, '..', '..', '.mongo-admin-credenciales.txt');

function opcionesSsl() {
  if (process.env.SST_PG_SSL !== '1') return undefined;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- SST_PG_CA es config del servidor, no una entrada del usuario
  return { ca: fs.readFileSync(process.env.SST_PG_CA, 'utf8'), rejectUnauthorized: true };
}

// La URI del administrador de Mongo no vive en .env (no se genera ahí: ver
// scripts/db/mongo-crear-usuarios.js), sino en este archivo, creado una sola vez junto a los
// usuarios y nunca subido al repositorio.
function obtenerUriMongoAdmin() {
  if (process.env.SST_MONGO_ADMIN_URI) return process.env.SST_MONGO_ADMIN_URI;
  if (!fs.existsSync(RUTA_CREDENCIALES_ADMIN)) {
    throw new Error(`No encontré ${RUTA_CREDENCIALES_ADMIN} ni SST_MONGO_ADMIN_URI en el entorno.`);
  }
  const contenido = fs.readFileSync(RUTA_CREDENCIALES_ADMIN, 'utf8');
  const linea = contenido.split('\n').find((l) => l.startsWith('URI completa:'));
  if (!linea) throw new Error(`${RUTA_CREDENCIALES_ADMIN} no tiene la línea "URI completa:".`);
  return linea.slice('URI completa:'.length).trim();
}

async function buscarQaPostgres(pg) {
  const { rows: trabajos } = await pg.query('SELECT id_trabajo, codigo FROM trabajo WHERE descripcion LIKE $1 OR descripcion LIKE $2', [PATRON_TRABAJO, PATRON_TRABAJO_LEGADO]);
  const { rows: usuarios } = await pg.query('SELECT id_usuario, correo FROM usuario WHERE correo LIKE $1', [PATRON_CORREO]);
  return { idsTrabajo: trabajos.map((t) => t.id_trabajo), codigos: trabajos.map((t) => t.codigo), idsUsuario: usuarios.map((u) => u.id_usuario), correos: usuarios.map((u) => u.correo) };
}

async function contarQaMongo(base, codigos, idsUsuario) {
  const codigosUsuario = idsUsuario.map(String);
  const condiciones = [];
  if (codigos.length) condiciones.push({ 'entidad.tipo': 'trabajo', 'entidad.codigo': { $in: codigos } });
  if (codigosUsuario.length) condiciones.push({ 'entidad.tipo': 'usuario', 'entidad.codigo': { $in: codigosUsuario } });
  const propuestas = codigos.length ? await base.collection('propuestas_diseno').countDocuments({ trabajoCodigo: { $in: codigos } }) : 0;
  const archivos = codigos.length ? await base.collection('disenos.files').countDocuments({ 'metadata.trabajoCodigo': { $in: codigos } }) : 0;
  const bitacora = condiciones.length ? await base.collection('bitacora_eventos').countDocuments({ $or: condiciones }) : 0;
  return { propuestas, archivos, bitacora };
}

async function limpiarPostgres(pg, { idsTrabajo, idsUsuario }) {
  if (idsTrabajo.length) {
    await pg.query('DELETE FROM aprobacion_diseno WHERE id_diseno IN (SELECT id_diseno FROM diseno WHERE id_trabajo = ANY($1))', [idsTrabajo]);
    await pg.query('DELETE FROM diseno WHERE id_trabajo = ANY($1)', [idsTrabajo]);
    await pg.query('DELETE FROM etapa_trabajo WHERE id_trabajo = ANY($1)', [idsTrabajo]);
    // trabajo_material se borra solo (ON DELETE CASCADE desde trabajo).
    await pg.query('DELETE FROM trabajo WHERE id_trabajo = ANY($1)', [idsTrabajo]);
  }
  if (idsUsuario.length) {
    // restablecimiento_contrasena.creado_por (NOT NULL, FK a usuario, sin CASCADE a propósito: ver
    // src/db/esquema.sql) registra quién generó cada enlace — con admin-crear.js (PARTE 2,
    // 06-12-2026) puede ser la propia cuenta nueva (alta por consola, sin sesión que actúe) o, como
    // aquí, una cuenta [QA] que a su vez creó OTRA cuenta [QA] desde la pantalla "Usuarios" durante
    // la verificación en vivo: sin este DELETE, borrar esa cuenta como "creado_por" de un enlace
    // ajeno que todavía no se borró (aunque también sea [QA] y esté en esta misma lista) viola la
    // llave foránea. id_usuario del propio enlace se borra solo (ON DELETE CASCADE desde usuario).
    await pg.query('DELETE FROM restablecimiento_contrasena WHERE creado_por = ANY($1)', [idsUsuario]);
    // sesion y restablecimiento_contrasena (por id_usuario) se borran solos (ON DELETE CASCADE
    // desde usuario). Si alguna de estas cuentas quedó como vendedor/responsable/diseñador/aprobador
    // de un trabajo que NO tenía el prefijo "[QA] " en su descripción, esto falla con una violación
    // de llave foránea en vez de borrar a medias — señal de que ese trabajo también debería haberse
    // marcado.
    await pg.query('DELETE FROM usuario WHERE id_usuario = ANY($1)', [idsUsuario]);
  }
}

async function limpiarMongo(base, codigos, idsUsuario) {
  const codigosUsuario = idsUsuario.map(String);
  if (codigos.length) {
    await base.collection('propuestas_diseno').deleteMany({ trabajoCodigo: { $in: codigos } });
    const archivos = await base.collection('disenos.files').find({ 'metadata.trabajoCodigo': { $in: codigos } }, { projection: { _id: 1 } }).toArray();
    const idsArchivo = archivos.map((a) => a._id);
    if (idsArchivo.length) {
      await base.collection('disenos.chunks').deleteMany({ files_id: { $in: idsArchivo } });
      await base.collection('disenos.files').deleteMany({ _id: { $in: idsArchivo } });
    }
  }
  const condiciones = [];
  if (codigos.length) condiciones.push({ 'entidad.tipo': 'trabajo', 'entidad.codigo': { $in: codigos } });
  if (codigosUsuario.length) condiciones.push({ 'entidad.tipo': 'usuario', 'entidad.codigo': { $in: codigosUsuario } });
  if (condiciones.length) await base.collection('bitacora_eventos').deleteMany({ $or: condiciones });
}

async function principal() {
  const pg = new Client({ connectionString: process.env.SST_PG_PROPIETARIO_URL, ssl: opcionesSsl() });
  await pg.connect();
  const mongoAdmin = new MongoClient(obtenerUriMongoAdmin(), { serverSelectionTimeoutMS: 4000 });
  await mongoAdmin.connect();
  const base = mongoAdmin.db(process.env.SST_MONGO_BASE || 'sst_kotoduo');

  try {
    const antes = await buscarQaPostgres(pg);
    const antesMongo = await contarQaMongo(base, antes.codigos, antes.idsUsuario);
    console.log(`Encontrado antes de limpiar: ${antes.codigos.length} trabajo(s) [QA] (${antes.codigos.join(', ') || '—'}), ${antes.correos.length} cuenta(s) desechable(s) (${antes.correos.join(', ') || '—'}), ${antesMongo.propuestas} propuesta(s) de Mongo, ${antesMongo.archivos} archivo(s) GridFS, ${antesMongo.bitacora} evento(s) de bitácora.`);

    await limpiarPostgres(pg, antes);
    await limpiarMongo(base, antes.codigos, antes.idsUsuario);

    const despues = await buscarQaPostgres(pg);
    const despuesMongo = await contarQaMongo(base, antes.codigos, antes.idsUsuario);
    const conteos = {
      'trabajo (descripción "[QA] ...")': despues.codigos.length,
      'usuario (correo "qa-...@kotoduo.test")': despues.correos.length,
      'propuestas_diseno de esos trabajos': despuesMongo.propuestas,
      'disenos.files de esos trabajos': despuesMongo.archivos,
      'bitacora_eventos de esos trabajos/cuentas': despuesMongo.bitacora,
    };
    let sinRastro = true;
    for (const [nombre, n] of Object.entries(conteos)) {
      console.log(`${n === 0 ? ' OK ' : 'FALLA'}  Conteo final de "${nombre}": ${n}`);
      if (n !== 0) sinRastro = false;
    }
    if (!sinRastro) {
      console.error('\nQuedó algún dato [QA] sin limpiar. Revisa los conteos de arriba.');
      process.exitCode = 1;
    } else {
      console.log('\nListo: no queda ningún dato de prueba [QA].');
    }
  } finally {
    await pg.end();
    await mongoAdmin.close();
  }
}

principal().catch((err) => {
  console.error('No fue posible limpiar los datos de QA:', err.message);
  process.exit(1);
});
