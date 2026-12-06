'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const request = require('supertest');
const { Client } = require('pg');
const { crearBaseRelacional } = require('../src/db/postgres');
const { crearBaseDocumental } = require('../src/db/mongo');
const { crearApp } = require('../src/app');
const { cargarEnv } = require('../scripts/cargarEnv');

cargarEnv();

function requerida(nombre) {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta ${nombre} en .env. Ejecuta "npm run db:crear" y "npm run mongo:iniciar" antes de correr las pruebas.`);
  return valor;
}

// Dos veces (42 min y 18 min) una corrida completa de "npm run pruebas" quedó colgada porque el
// teardown de una sola suite se trababa sin límite de tiempo (conectar o consultar podía esperar
// para siempre). Ninguna espera de limpieza de este archivo puede quedar sin un tope: si algo no
// termina a tiempo, se reporta como fallo (no se esconde) pero nunca bloquea el resto de la corrida.
const TIEMPO_LIMITE_TEARDOWN_MS = 15000;
function conTiempoLimite(promesa, ms, etiqueta) {
  let temporizador;
  const limite = new Promise((_, reject) => {
    temporizador = setTimeout(() => reject(new Error(`${etiqueta}: no terminó en ${ms} ms`)), ms);
  });
  return Promise.race([promesa, limite]).finally(() => clearTimeout(temporizador));
}

// Base PostgreSQL real y temporal (sst_prueba_xxxx), creada con el rol sst_pruebas (CREATEDB, sin
// superusuario) y destruida al terminar la suite. La contraseña del superusuario postgres nunca
// se necesita para esto.
async function crearBasePruebaPostgres() {
  const urlPruebas = requerida('SST_PG_PRUEBAS_URL');
  const nombreBase = `sst_prueba_${crypto.randomBytes(4).toString('hex')}`;
  // connectionTimeoutMillis/query_timeout: por defecto pg espera para siempre tanto para conectar
  // como para que responda una consulta; sin esto, un servidor sobrecargado cuelga el teardown en
  // vez de fallar rápido.
  const opcionesAdmin = { connectionString: urlPruebas, connectionTimeoutMillis: 5000, query_timeout: 8000 };

  const administracion = new Client(opcionesAdmin);
  await administracion.connect();
  await administracion.query(`CREATE DATABASE ${nombreBase}`);
  await administracion.end();

  const urlBasePrueba = new URL(urlPruebas);
  urlBasePrueba.pathname = `/${nombreBase}`;

  const clienteEsquema = new Client({ connectionString: urlBasePrueba.toString(), connectionTimeoutMillis: 5000, query_timeout: 8000 });
  await clienteEsquema.connect();
  await clienteEsquema.query(fs.readFileSync(path.join(__dirname, '..', 'src', 'db', 'esquema.sql'), 'utf8'));
  await clienteEsquema.query(fs.readFileSync(path.join(__dirname, '..', 'src', 'db', 'semilla.sql'), 'utf8'));
  await clienteEsquema.end();

  async function destruir() {
    const administracion2 = new Client(opcionesAdmin);
    await administracion2.connect();
    try {
      // No depender solo de "WITH (FORCE)" para soltar conexiones que hayan quedado abiertas a
      // esta base (por ejemplo, si el pool de la app todavía no terminó de cerrarse): se cortan
      // explícitamente antes de intentar el DROP, igual que pide la causa raíz ya diagnosticada.
      await administracion2.query(
        'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
        [nombreBase],
      );
      await administracion2.query(`DROP DATABASE IF EXISTS ${nombreBase} WITH (FORCE)`);
    } finally {
      await administracion2.end().catch(() => {});
    }
  }

  return { url: urlBasePrueba.toString(), destruir };
}

// Contexto aislado por suite: PostgreSQL y MongoDB reales y propios, eliminados al terminar.
async function crearContexto({ envolverMongo, entornoExtra = {} } = {}) {
  const entorno = {
    puerto: 0, produccion: false, secretoJwt: crypto.randomBytes(48).toString('hex'),
    claveMfa: crypto.randomBytes(32).toString('base64'),
    minutosAcceso: 15, horasSesion: 8, minutosInactividad: 30, minutosRestablecimiento: 30, minutosDesafioMfa: 5,
    limiteGeneral: 100000, // sin límite general en las pruebas, salvo que una prueba lo fije
    urlBase: 'http://localhost:3000', // para los enlaces de primer acceso/restablecimiento; una prueba puede sobrescribirlo
    archivoMaxMb: 15,
    confiarProxy: false,
    ...entornoExtra,
  };

  const basePruebaPg = await crearBasePruebaPostgres();
  const pgReal = await crearBaseRelacional(basePruebaPg.url);
  // Los servicios solo conocen pg.close(): se envuelve para que además borre la base temporal.
  // Cerrar el pool local y soltar la base temporal no dependen uno del otro: si pool.end()
  // quedara esperando un cliente que nunca se liberó, el DROP DATABASE ... WITH (FORCE) de todos
  // modos corta esa conexión en el servidor, en vez de esperar a que pool.end() termine primero
  // (antes era secuencial: un pool.end() colgado nunca dejaba llegar al DROP).
  const pg = {
    ...pgReal,
    close: async () => {
      const resultados = await Promise.allSettled([
        conTiempoLimite(pgReal.close(), TIEMPO_LIMITE_TEARDOWN_MS, 'PostgreSQL: pool.end()'),
        conTiempoLimite(basePruebaPg.destruir(), TIEMPO_LIMITE_TEARDOWN_MS, 'PostgreSQL: destruir la base temporal'),
      ]);
      const fallos = resultados.filter((r) => r.status === 'rejected').map((r) => r.reason.message);
      if (fallos.length) throw new Error(fallos.join(' | '));
    },
  };

  const nombreBaseMongo = `sst_prueba_${crypto.randomBytes(4).toString('hex')}`;
  const { cliente, db } = await crearBaseDocumental(requerida('SST_MONGO_PRUEBAS_URI'), nombreBaseMongo);
  const mongoDb = envolverMongo ? envolverMongo(db) : db;
  const registro = { error: () => {} };
  const { app, servicios } = crearApp({ entorno, pg, mongoDb, registro });

  // Usuarios de prueba del caso (contraseñas generadas en cada ejecución)
  const usuarios = {};
  const definiciones = [
    ['koto', 'Koto', 'ADMINISTRADOR', 'Administración'],
    ['marcela', 'Marcela Fuentes', 'PRODUCCION', null],
    ['valentina', 'Valentina Rojas', 'DISENO', 'Diseño'],
    ['jorge', 'Jorge Saavedra', 'VENDEDOR', 'Ventas'],
    ['luis', 'Luis Cárdenas', 'OPERARIO', 'Bordado'],
    ['camila', 'Camila Soto', 'OPERARIO', 'Sublimación'],
  ];
  for (const [clave, nombre, rol, area] of definiciones) {
    const correo = `${clave}@kotoduo.test`;
    const contrasena = `Prueba-${crypto.randomBytes(9).toString('base64url')}`;
    const { idUsuario } = await servicios.usuarios.crear(null, { nombre, correo, contrasena, rol, area });
    usuarios[clave] = { idUsuario, correo, contrasena, rol };
  }

  async function iniciarSesion(clave) {
    const agente = request.agent(app);
    const { correo, contrasena } = usuarios[clave];
    const res = await agente.post('/api/auth/login').send({ correo, contrasena });
    if (res.status !== 200) throw new Error(`No fue posible iniciar sesión como ${clave}: ${res.status}`);
    const csrf = res.body.csrf;
    return {
      agente,
      csrf,
      cookies: res.headers['set-cookie'], // cookies originales de la respuesta, para probar la renovación
      get: (url) => agente.get(url),
      post: (url, cuerpo) => agente.post(url).set('X-CSRF-Token', csrf).send(cuerpo),
      patch: (url, cuerpo) => agente.patch(url).set('X-CSRF-Token', csrf).send(cuerpo),
    };
  }

  async function cerrar() {
    // Mongo y PostgreSQL se cierran en paralelo, cada uno con su propio límite de tiempo: así, el
    // teardown completo de esta función nunca puede tardar más que TIEMPO_LIMITE_TEARDOWN_MS, sin
    // importar cuál de los dos se cuelgue.
    const resultados = await Promise.allSettled([
      conTiempoLimite((async () => { await db.dropDatabase(); await cliente.close(); })(), TIEMPO_LIMITE_TEARDOWN_MS, 'MongoDB: dropDatabase/close'),
      conTiempoLimite(pg.close(), TIEMPO_LIMITE_TEARDOWN_MS, 'PostgreSQL: close'),
    ]);
    const fallos = resultados.filter((r) => r.status === 'rejected').map((r) => r.reason.message);
    if (fallos.length) throw new Error(`cerrar(): ${fallos.join(' | ')}`);
  }

  // pgUrl/mongoUri/mongoBase/entorno (PARTE 2, 06-12-2026): para que una prueba pueda ejecutar los
  // scripts de consola (scripts/admin-crear.js, scripts/admin-enlace.js) como procesos hijos,
  // apuntados a esta MISMA base temporal, en vez de reimplementar su lógica a mano en la prueba.
  return { app, pg, mongoDb: db, servicios, usuarios, iniciarSesion, cerrar, pgUrl: basePruebaPg.url, mongoUri: requerida('SST_MONGO_PRUEBAS_URI'), mongoBase: nombreBaseMongo, entorno };
}

// Cabeceras reales (primeros bytes) de archivos válidos, codificadas en base64
const CABECERAS = {
  pdf: Buffer.from('%PDF-1.7\n%âãÏÓ', 'latin1').toString('base64'),
  png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64'),
  svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">').toString('base64'),
};

function fechaEnDias(dias) {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
}

module.exports = { crearContexto, CABECERAS, fechaEnDias, conTiempoLimite, TIEMPO_LIMITE_TEARDOWN_MS };
