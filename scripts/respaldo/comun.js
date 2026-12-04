'use strict';
// Piezas compartidas por "npm run respaldo" y "npm run respaldo:probar": búsqueda de las
// herramientas externas, lectura de credenciales sin mostrarlas y ejecución con la salida censurada.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { cargarEnv } = require('../cargarEnv');

cargarEnv();

const RAIZ = path.join(__dirname, '..', '..');
const CARPETA_RESPALDOS = path.join(RAIZ, 'respaldos');
const RUTA_CREDENCIALES_MONGO_ADMIN = path.join(RAIZ, '.mongo-admin-credenciales.txt');
const EXT = process.platform === 'win32' ? '.exe' : '';

function buscarEnPath(nombre) {
  for (const carpeta of (process.env.PATH || '').split(path.delimiter)) {
    if (!carpeta) continue;
    const ruta = path.join(carpeta, nombre + EXT);
    if (fs.existsSync(ruta)) return ruta;
  }
  return null;
}

// Herramientas de PostgreSQL: PATH y, en Windows, la carpeta típica de instalación (misma idea que
// buscarMongod en mongo-iniciar.js). Se prefiere la versión igual a la del servidor: una herramienta
// más nueva escribe instrucciones que un servidor anterior no entiende al restaurar.
function buscarHerramientaPg(nombre, versionMayor = null) {
  if (process.env.SST_PG_BIN) {
    const ruta = path.join(process.env.SST_PG_BIN, nombre + EXT);
    if (fs.existsSync(ruta)) return ruta;
  }
  const base = 'C:\\Program Files\\PostgreSQL';
  if (versionMayor && fs.existsSync(base)) {
    const ruta = path.join(base, String(versionMayor), 'bin', nombre + EXT);
    if (fs.existsSync(ruta)) return ruta;
  }
  const enPath = buscarEnPath(nombre);
  if (enPath) return enPath;
  if (fs.existsSync(base)) {
    const versiones = fs.readdirSync(base).sort((a, b) => Number(b) - Number(a));
    for (const version of versiones) {
      const ruta = path.join(base, version, 'bin', nombre + EXT);
      if (fs.existsSync(ruta)) return ruta;
    }
  }
  return null;
}

// Herramientas de MongoDB (mongodump/mongorestore): SST_MONGO_TOOLS_BIN, PATH o la carpeta MongoDB\Tools de Program Files. No hay
// alternativa de reemplazo: si faltan, el proceso se detiene con un mensaje claro.
function buscarHerramientaMongo(nombre) {
  if (process.env.SST_MONGO_TOOLS_BIN) {
    const ruta = path.join(process.env.SST_MONGO_TOOLS_BIN, nombre + EXT);
    if (fs.existsSync(ruta)) return ruta;
  }
  const enPath = buscarEnPath(nombre);
  if (enPath) return enPath;
  const base = 'C:\\Program Files\\MongoDB\\Tools';
  if (fs.existsSync(base)) {
    const versiones = fs.readdirSync(base).sort((a, b) => Number(b) - Number(a));
    for (const version of versiones) {
      const ruta = path.join(base, version, 'bin', nombre + EXT);
      if (fs.existsSync(ruta)) return ruta;
    }
  }
  return null;
}

function exigirHerramienta(ruta, nombre, ayuda) {
  if (!ruta) throw new Error(`No se encontró "${nombre}". ${ayuda}`);
  return ruta;
}

// Despliegue en AWS (prompt 2, 04-12-2026): contra RDS con TLS obligatorio (sslmode=verify-full),
// tanto el cliente de "pg" como pg_dump/pg_restore (que leen PGSSLMODE/PGSSLROOTCERT, variables
// estándar de libpq) necesitan las mismas credenciales TLS que ya usa el servidor en marcha
// (src/db/postgres.js). Sin SST_PG_SSL=1, todo sigue como siempre (sin TLS, como en desarrollo local).
function opcionesSslPg() {
  if (process.env.SST_PG_SSL !== '1') return { cliente: undefined, entorno: {} };
  const ca = process.env.SST_PG_CA;
  if (!ca) throw new Error('SST_PG_SSL=1 requiere SST_PG_CA (ruta al paquete de la entidad certificadora de RDS).');
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return { cliente: { ca: fs.readFileSync(ca, 'utf8'), rejectUnauthorized: true }, entorno: { PGSSLMODE: 'verify-full', PGSSLROOTCERT: ca } };
}

async function versionMayorPg(url) {
  const { Client } = require('pg');
  const cliente = new Client({ connectionString: url, ssl: opcionesSslPg().cliente });
  await cliente.connect();
  try {
    return Math.floor(Number((await cliente.query('SHOW server_version_num')).rows[0].server_version_num) / 10000);
  } finally { await cliente.end(); }
}

function datosPostgres(url) {
  const u = new URL(url);
  return {
    host: u.hostname, puerto: u.port || '5432', usuario: decodeURIComponent(u.username),
    clave: decodeURIComponent(u.password), base: u.pathname.replace(/^\//, ''),
  };
}

function datosMongo(uri) {
  const u = new URL(uri);
  return {
    host: u.hostname, puerto: u.port || '27017', usuario: decodeURIComponent(u.username),
    clave: decodeURIComponent(u.password), authSource: u.searchParams.get('authSource') || 'admin',
  };
}

// La URI del usuario de administración de MongoDB no está en .env (allí solo está la de la
// aplicación): se toma de SST_MONGO_ADMIN_URI si existe o, si no, del archivo local que dejó
// mongo-crear-usuarios.js, ambos fuera de git. Nunca se imprime.
function uriMongoAdmin() {
  if (process.env.SST_MONGO_ADMIN_URI) return process.env.SST_MONGO_ADMIN_URI;
  if (fs.existsSync(RUTA_CREDENCIALES_MONGO_ADMIN)) {
    const linea = fs.readFileSync(RUTA_CREDENCIALES_MONGO_ADMIN, 'utf8').split(/\r?\n/)
      .find((l) => l.startsWith('URI completa:'));
    if (linea) return linea.slice('URI completa:'.length).trim();
  }
  throw new Error('No hay credenciales del administrador de MongoDB (SST_MONGO_ADMIN_URI o .mongo-admin-credenciales.txt).');
}

function censurar(texto, secretos) {
  let salida = texto;
  for (const secreto of secretos) {
    if (secreto) salida = salida.split(secreto).join('***');
  }
  return salida;
}

// Ejecuta un programa externo, devuelve su salida ya censurada y falla con código de salida distinto de 0.
function ejecutar(programa, argumentos, { entorno = {}, secretos = [] } = {}) {
  return new Promise((resolve, reject) => {
    const hijo = spawn(programa, argumentos, { env: { ...process.env, ...entorno }, windowsHide: true });
    let salida = '';
    hijo.stdout.on('data', (d) => { salida += d; });
    hijo.stderr.on('data', (d) => { salida += d; });
    hijo.on('error', (err) => reject(new Error(censurar(err.message, secretos))));
    hijo.on('close', (codigo) => {
      const limpia = censurar(salida, secretos).trim();
      if (codigo === 0) resolve(limpia);
      else reject(new Error(`${path.basename(programa)} terminó con código ${codigo}.\n${limpia}`));
    });
  });
}

// Las herramientas de MongoDB aceptan la contraseña en un archivo --config, así no aparece en la
// lista de procesos. El archivo vive en la carpeta temporal y se borra siempre.
async function conArchivoConfigMongo(datos, trabajo) {
  const archivo = path.join(os.tmpdir(), `sst-mongo-${process.pid}-${Date.now()}.yml`);
  fs.writeFileSync(archivo, `password: ${JSON.stringify(datos.clave)}\n`, { mode: 0o600 });
  try { return await trabajo(archivo); } finally { fs.rmSync(archivo, { force: true }); }
}

function argumentosMongo(datos, archivoConfig) {
  return ['--host', datos.host, '--port', datos.puerto, '--username', datos.usuario,
    '--authenticationDatabase', datos.authSource, '--config', archivoConfig];
}

function sellarFecha(fecha = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${p(fecha.getMonth() + 1)}-${p(fecha.getDate())}_${p(fecha.getHours())}-${p(fecha.getMinutes())}-${p(fecha.getSeconds())}`;
}

module.exports = {
  RAIZ, CARPETA_RESPALDOS, buscarHerramientaPg, buscarHerramientaMongo, exigirHerramienta,
  datosPostgres, versionMayorPg, datosMongo, uriMongoAdmin, ejecutar, conArchivoConfigMongo, argumentosMongo, sellarFecha,
  opcionesSslPg,
};
