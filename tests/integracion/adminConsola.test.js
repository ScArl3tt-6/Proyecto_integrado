'use strict';
// Administración por consola (PARTE 2, revisión del equipo, 06-12-2026): scripts/admin-crear.js y
// scripts/admin-enlace.js, probados como procesos reales (no solo la función de servicio que
// envuelven), contra la misma base temporal que el resto de las pruebas de integración.
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { crearContexto } = require('../contexto');

function sha256(valor) {
  return crypto.createHash('sha256').update(valor).digest('hex');
}

const RUTA_ADMIN_CREAR = path.join(__dirname, '..', '..', 'scripts', 'admin-crear.js');
const RUTA_ADMIN_ENLACE = path.join(__dirname, '..', '..', 'scripts', 'admin-enlace.js');

function ejecutar(ctx, ruta, args) {
  return execFileSync('node', [ruta, ...args], {
    env: {
      ...process.env,
      SST_PG_URL: ctx.pgUrl,
      SST_MONGO_URI: ctx.mongoUri,
      SST_MONGO_BASE: ctx.mongoBase,
      SST_JWT_SECRETO: ctx.entorno.secretoJwt,
      SST_MFA_CLAVE: ctx.entorno.claveMfa,
      SST_URL_BASE: ctx.entorno.urlBase,
      SST_PUERTO: '0',
    },
    encoding: 'utf8',
  });
}

// Intenta ejecutar y devuelve { estado, salida, error } en vez de dejar que execFileSync lance,
// para las pruebas que esperan un código de salida distinto de 0 (correo inválido, cuenta que no
// existe) sin volverse un try/catch repetido en cada una.
function intentar(ctx, ruta, args) {
  try {
    const salida = ejecutar(ctx, ruta, args);
    return { estado: 0, salida };
  } catch (err) {
    return { estado: err.status, salida: (err.stdout || '') + (err.stderr || '') };
  }
}

function extraerToken(salida) {
  const coincidencia = salida.match(/\/#\/restablecer\/(\S+)/);
  return coincidencia ? coincidencia[1] : null;
}

async function eventosBitacora(ctx, tipo, idUsuario) {
  return ctx.mongoDb.collection('bitacora_eventos').find({ tipo, 'entidad.codigo': String(idUsuario) }).toArray();
}

describe('Administración del sistema por consola (admin:crear / admin:enlace)', () => {
  let ctx;
  beforeAll(async () => { ctx = await crearContexto(); });
  afterAll(async () => ctx.cerrar());

  test('CP-108 admin:crear valida correo y nombre antes de tocar la base', () => {
    const correoInvalido = intentar(ctx, RUTA_ADMIN_CREAR, ['--correo', 'no-es-un-correo', '--nombre', 'Alguien Válido']);
    expect(correoInvalido.estado).toBe(1);
    expect(correoInvalido.salida).toMatch(/Datos inválidos/);

    const nombreConEtiquetas = intentar(ctx, RUTA_ADMIN_CREAR, ['--correo', 'alguien@kotoduo.test', '--nombre', '<script>']);
    expect(nombreConEtiquetas.estado).toBe(1);
    expect(nombreConEtiquetas.salida).toMatch(/Datos inválidos/);

    const nombreMuyCorto = intentar(ctx, RUTA_ADMIN_CREAR, ['--correo', 'alguien@kotoduo.test', '--nombre', 'Yo']);
    expect(nombreMuyCorto.estado).toBe(1);
  });

  test('CP-109 admin:crear crea la cuenta (rol ADMINISTRADOR, área Administración), entrega un enlace y registra CUENTA_CREADA_POR_CONSOLA sin datos sensibles; repetirlo con el mismo correo no la duplica', async () => {
    const correo = 'consola-nueva@kotoduo.test';
    const salida = ejecutar(ctx, RUTA_ADMIN_CREAR, ['--correo', correo, '--nombre', 'Consola Nueva']);
    expect(salida).toMatch(/Cuenta de Administración creada/);
    const token = extraerToken(salida);
    expect(token).toBeTruthy();

    const { rows } = await ctx.pg.query(
      `SELECT u.id_usuario, u.nombre, u.activo, r.nombre AS rol, a.nombre AS area
         FROM usuario u JOIN rol r ON r.id_rol = u.id_rol LEFT JOIN area a ON a.id_area = u.id_area
        WHERE u.correo = $1`,
      [correo],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ nombre: 'Consola Nueva', rol: 'ADMINISTRADOR', area: 'Administración', activo: true });
    const idUsuario = rows[0].id_usuario;

    const eventos = await eventosBitacora(ctx, 'CUENTA_CREADA_POR_CONSOLA', idUsuario);
    expect(eventos).toHaveLength(1);
    expect(eventos[0].usuario).toEqual({ id: idUsuario, rol: 'ADMINISTRADOR' });
    // Ni la salida del script ni el evento de Bitácora deben contener el hash de la contraseña ni
    // ningún secreto: la Bitácora en Mongo nunca guarda columnas de "usuario" (solo id y rol).
    expect(JSON.stringify(eventos[0])).not.toMatch(/hash|\$argon2/i);
    expect(salida).not.toMatch(/hash|\$argon2/i);

    // Repetir con el mismo correo: idempotente, no duplica la cuenta ni el evento.
    const segunda = ejecutar(ctx, RUTA_ADMIN_CREAR, ['--correo', correo, '--nombre', 'Consola Nueva']);
    expect(segunda).toMatch(/Ya existe una cuenta/);
    const { rows: filasTrasRepetir } = await ctx.pg.query('SELECT id_usuario FROM usuario WHERE correo = $1', [correo]);
    expect(filasTrasRepetir).toHaveLength(1);
    expect(await eventosBitacora(ctx, 'CUENTA_CREADA_POR_CONSOLA', idUsuario)).toHaveLength(1);
  });

  test('CP-110 el enlace de admin:crear vence a los minutos configurados, sirve una sola vez y reinicia el contador de intentos fallidos al usarse', async () => {
    const correo = 'consola-enlace-uso@kotoduo.test';
    const salida = ejecutar(ctx, RUTA_ADMIN_CREAR, ['--correo', correo, '--nombre', 'Consola Enlace Uso']);
    const token = extraerToken(salida);
    expect(token).toBeTruthy();

    const { rows } = await ctx.pg.query('SELECT id_usuario FROM usuario WHERE correo = $1', [correo]);
    const idUsuario = rows[0].id_usuario;

    // Simula una cuenta con intentos fallidos previos y bloqueo vigente (como si alguien hubiese
    // probado contraseñas incorrectas antes de perder el acceso del todo).
    await ctx.pg.query("UPDATE usuario SET intentos_fallidos = 7, bloqueado_hasta = now() + interval '10 minutes' WHERE id_usuario = $1", [idUsuario]);

    const nueva = 'Verificar-Reinicio-99';
    const primerUso = await ctx.servicios.autenticacion.restablecerContrasena({ token, nueva, ip: '127.0.0.1' });
    expect(primerUso).toEqual({ ok: true });

    const { rows: trasUso } = await ctx.pg.query('SELECT intentos_fallidos, bloqueado_hasta FROM usuario WHERE id_usuario = $1', [idUsuario]);
    expect(trasUso[0].intentos_fallidos).toBe(0);
    expect(trasUso[0].bloqueado_hasta).toBeNull();

    // Un solo uso: el mismo token ya no sirve.
    const segundoUso = await ctx.servicios.autenticacion.restablecerContrasena({ token, nueva: 'Otra-Password-Reinicio-2', ip: '127.0.0.1' });
    expect(segundoUso).toEqual({ ok: false });

    // Vencimiento: un enlace nuevo cuyo "expira_en" ya pasó tampoco sirve.
    const salida2 = ejecutar(ctx, RUTA_ADMIN_ENLACE, ['--correo', correo]);
    const tokenVencido = extraerToken(salida2);
    await ctx.pg.query("UPDATE restablecimiento_contrasena SET expira_en = now() - interval '1 minute' WHERE hash_token = $1", [sha256(tokenVencido)]);
    const usoVencido = await ctx.servicios.autenticacion.restablecerContrasena({ token: tokenVencido, nueva: 'Otra-Password-Reinicio-2', ip: '127.0.0.1' });
    expect(usoVencido).toEqual({ ok: false });
  });

  test('CP-111 admin:enlace exige una cuenta de Administración existente, entrega un enlace de restablecimiento y registra ENLACE_GENERADO_POR_CONSOLA', async () => {
    const inexistente = intentar(ctx, RUTA_ADMIN_ENLACE, ['--correo', 'nadie-con-este-correo@kotoduo.test']);
    expect(inexistente.estado).toBe(1);
    expect(inexistente.salida).toMatch(/No existe ninguna cuenta de Administración/);

    // Una cuenta que existe pero no es de Administración (Jorge, VENDEDOR) tampoco sirve.
    const noAdmin = intentar(ctx, RUTA_ADMIN_ENLACE, ['--correo', ctx.usuarios.jorge.correo]);
    expect(noAdmin.estado).toBe(1);
    expect(noAdmin.salida).toMatch(/No existe ninguna cuenta de Administración/);

    const salida = ejecutar(ctx, RUTA_ADMIN_ENLACE, ['--correo', ctx.usuarios.koto.correo]);
    expect(salida).toMatch(/Enlace de restablecimiento/);
    const token = extraerToken(salida);
    expect(token).toBeTruthy();
    expect(salida).not.toMatch(/hash|\$argon2/i);

    const eventos = await eventosBitacora(ctx, 'ENLACE_GENERADO_POR_CONSOLA', ctx.usuarios.koto.idUsuario);
    expect(eventos).toHaveLength(1);
    expect(eventos[0].usuario).toEqual({ id: ctx.usuarios.koto.idUsuario, rol: 'ADMINISTRADOR' });
  });
});
