'use strict';
// Recuperación de acceso de una cuenta de Administración existente, por consola (PARTE 2, revisión
// del equipo, 06-12-2026): mismo mecanismo que "Generar enlace" en la pantalla "Usuarios", para
// cuando quien perdió el acceso es la única persona de Administración que queda (y por lo tanto no
// hay nadie más con sesión para generárselo desde ahí). Ver docs/ADMINISTRACION_DEL_SISTEMA.md.
//
// Solo puede ejecutarlo quien ya tiene acceso al servidor y a las claves de la base (no existe
// ningún endpoint web para esto). Uso:
//   npm run admin:enlace -- --correo alguien@kotoduo.cl
//
// Al USARSE (POST /api/auth/restablecer, igual que cualquier enlace de restablecimiento), reinicia
// el contador de intentos fallidos y la espera de bloqueo de la cuenta
// (servicioAutenticacion.restablecerContrasena): no hace falta nada especial aquí para eso. El
// enlace se imprime SOLO en esta terminal, nunca se guarda en ningún archivo.
const { z } = require('zod');
const { cargarEnv } = require('./cargarEnv');
const { leerArgumentos } = require('./leerArgumentos');

cargarEnv();

const { cargarEntorno } = require('../src/config/entorno');
const { crearBaseRelacional } = require('../src/db/postgres');
const { crearBaseDocumental } = require('../src/db/mongo');
const { crearApp } = require('../src/app');

const esquema = z.strictObject({ correo: z.email().max(120) });

async function principal() {
  let datos;
  try {
    const argumentos = leerArgumentos(process.argv.slice(2), ['correo']);
    datos = esquema.parse(argumentos);
  } catch (err) {
    const mensaje = err instanceof z.ZodError ? err.issues.map((i) => i.message).join('; ') : err.message;
    console.error(`Datos inválidos: ${mensaje}`);
    console.error('Uso: npm run admin:enlace -- --correo <correo>');
    process.exit(1);
    return;
  }

  const entorno = cargarEntorno();
  const pg = await crearBaseRelacional(entorno.pgUrl, { ssl: entorno.pgSsl, ca: entorno.pgCa });
  const { cliente: mongoCliente, db: mongoDb } = await crearBaseDocumental(entorno.mongoUri, entorno.mongoBase);
  try {
    const { servicios } = crearApp({ entorno, pg, mongoDb });
    const { rows } = await pg.query(
      `SELECT u.id_usuario FROM usuario u JOIN rol r ON r.id_rol = u.id_rol
        WHERE u.correo = $1 AND r.nombre = 'ADMINISTRADOR'`,
      [datos.correo.toLowerCase()],
    );
    if (!rows[0]) {
      console.log(`No existe ninguna cuenta de Administración con el correo ${datos.correo}.`);
      process.exitCode = 1;
      return;
    }
    const idUsuario = rows[0].id_usuario;
    // Sin sesión que actúe (consola, no la pantalla "Usuarios"): mismo criterio de auto-atribución
    // que admin-crear.js para "creado_por" (NOT NULL, FK a usuario).
    const resultado = await servicios.usuarios.generarEnlaceRestablecimiento(
      { id: idUsuario, rol: 'ADMINISTRADOR' },
      idUsuario,
      { tipoEvento: 'ENLACE_GENERADO_POR_CONSOLA' },
    );
    console.log(`Enlace de restablecimiento para ${datos.correo} (un solo uso, vence en ${resultado.minutos} minutos) — entrégalo por un canal aparte, nunca lo guardes en un archivo:`);
    console.log(resultado.enlace);
  } finally {
    await pg.close();
    await mongoCliente.close();
  }
}

principal().catch((err) => {
  console.error('No fue posible generar el enlace:', err.message);
  process.exit(1);
});
