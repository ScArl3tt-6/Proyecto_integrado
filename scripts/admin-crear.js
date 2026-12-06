'use strict';
// Alta del primer administrador (o de uno adicional) de una instalación real, por consola (PARTE
// 2, revisión del equipo, 06-12-2026): el sistema no trae ninguna cuenta ni contraseña por
// defecto, y hasta ahora la única forma de obtener una cuenta de Administración era el sembrado de
// demostración (demo:sembrar), que no corresponde a una instalación real. Ver
// docs/ADMINISTRACION_DEL_SISTEMA.md.
//
// Solo puede ejecutarlo quien ya tiene acceso al servidor y a las claves de la base (no existe
// ningún endpoint web para esto): es, en los hechos, el mismo nivel de confianza que ya hace falta
// para leer /etc/sst-kotoduo/.env. Uso:
//   npm run admin:crear -- --correo alguien@kotoduo.cl --nombre "Nombre Apellido"
//
// Imprime el enlace de primer acceso SOLO en esta terminal (nunca se guarda en ningún archivo ni
// se registra en la Bitácora): quien lo ejecuta debe copiarlo y entregarlo a la persona dueña de la
// cuenta por un canal aparte. Vence en los mismos minutos que cualquier enlace de restablecimiento
// (entorno.minutosRestablecimiento, 30 por defecto) y sirve una sola vez.
const { z } = require('zod');
const { cargarEnv } = require('./cargarEnv');
const { leerArgumentos } = require('./leerArgumentos');

cargarEnv();

const { cargarEntorno } = require('../src/config/entorno');
const { crearBaseRelacional } = require('../src/db/postgres');
const { crearBaseDocumental } = require('../src/db/mongo');
const { crearApp } = require('../src/app');
const { ErrorNegocio } = require('../src/dominio/errores');
const { SIN_ETIQUETAS, MENSAJE_SIN_ETIQUETAS } = require('../src/dominio/textoSeguro');

// Mismas reglas que el alta de cuentas desde la pantalla "Usuarios" (esquemaNuevo en
// src/modulos/usuarios/rutasUsuarios.js): un solo lugar para no dejar que diverjan.
const esquema = z.strictObject({
  correo: z.email().max(120),
  nombre: z.string().trim().min(3).max(80).regex(SIN_ETIQUETAS, MENSAJE_SIN_ETIQUETAS),
});

async function principal() {
  let datos;
  try {
    const argumentos = leerArgumentos(process.argv.slice(2), ['correo', 'nombre']);
    datos = esquema.parse(argumentos);
  } catch (err) {
    const mensaje = err instanceof z.ZodError ? err.issues.map((i) => i.message).join('; ') : err.message;
    console.error(`Datos inválidos: ${mensaje}`);
    console.error('Uso: npm run admin:crear -- --correo <correo> --nombre "<nombre>"');
    process.exit(1);
    return;
  }

  const entorno = cargarEntorno();
  const pg = await crearBaseRelacional(entorno.pgUrl, { ssl: entorno.pgSsl, ca: entorno.pgCa });
  const { cliente: mongoCliente, db: mongoDb } = await crearBaseDocumental(entorno.mongoUri, entorno.mongoBase);
  try {
    const { servicios } = crearApp({ entorno, pg, mongoDb });
    let resultado;
    try {
      resultado = await servicios.usuarios.crear(null, {
        nombre: datos.nombre,
        correo: datos.correo,
        rol: 'ADMINISTRADOR',
        area: 'Administración',
        tipoEventoPrimerAcceso: 'CUENTA_CREADA_POR_CONSOLA',
      });
    } catch (err) {
      if (err instanceof ErrorNegocio && err.estadoHttp === 409) {
        console.log(`Ya existe una cuenta con el correo ${datos.correo}; no se creó ninguna nueva (operación idempotente).`);
        return;
      }
      throw err;
    }
    console.log(`Cuenta de Administración creada (id ${resultado.idUsuario}, ${datos.correo}).`);
    console.log(`Enlace de primer acceso (un solo uso, vence en ${resultado.minutos} minutos) — entrégalo por un canal aparte, nunca lo guardes en un archivo:`);
    console.log(resultado.enlace);
  } finally {
    await pg.close();
    await mongoCliente.close();
  }
}

principal().catch((err) => {
  console.error('No fue posible crear la cuenta:', err.message);
  process.exit(1);
});
