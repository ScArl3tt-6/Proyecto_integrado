'use strict';
const crypto = require('node:crypto');
const request = require('supertest');
const { crearContexto } = require('../contexto');

// DEF-59 (05-12-2026): reemplaza el bloqueo fijo de 5 intentos/15 minutos por una espera
// progresiva (1-2 sin espera, 3º 1 min, 4º 5 min, 5º 15 min, 6º 1 h, 7º 6 h, 8º+ 24 h, tope). El
// contador (usuario.intentos_fallidos) nunca se reinicia solo porque una espera terminó: solo con
// un ingreso correcto o una contraseña nueva por enlace (restablecimiento o primer acceso).
//
// "Reloj simulado, no esperas reales" (como pide la tarea): en vez de esperar minutos u horas de
// verdad, se adelanta "bloqueado_hasta" al pasado con una UPDATE directa — el mismo efecto que
// dejar pasar el tiempo real, sin tocar el reloj del sistema ni los temporizadores de Jest (que
// romperían las solicitudes HTTP reales de supertest/pg si se simularan con jest.useFakeTimers).
async function crearCuentaDesechable(ctx, etiqueta) {
  const correo = `qa-bloqueo-${etiqueta}-${crypto.randomBytes(4).toString('hex')}@kotoduo.test`;
  const contrasena = `Prueba-${crypto.randomBytes(9).toString('base64url')}`;
  const { idUsuario } = await ctx.servicios.usuarios.crear(null, {
    nombre: 'Cuenta desechable QA', correo, contrasena, rol: 'VENDEDOR', area: 'Ventas',
  });
  return { idUsuario, correo, contrasena };
}

async function simularEsperaVencida(ctx, idUsuario) {
  await ctx.pg.query("UPDATE usuario SET bloqueado_hasta = now() - interval '1 second' WHERE id_usuario = $1", [idUsuario]);
}

function intentar(ctx, correo, contrasena = 'clave-incorrecta-cualquiera') {
  return request(ctx.app).post('/api/auth/login').send({ correo, contrasena });
}

async function intentosFallidosDe(ctx, idUsuario) {
  const { rows } = await ctx.pg.query('SELECT intentos_fallidos, bloqueado_hasta FROM usuario WHERE id_usuario = $1', [idUsuario]);
  return rows[0];
}

describe('Bloqueo progresivo por intentos fallidos (DEF-59)', () => {
  let ctx;
  beforeAll(async () => { ctx = await crearContexto(); });
  afterAll(async () => ctx.cerrar());

  test('CP-94 el 1º y el 2º intento fallido no generan ninguna espera', async () => {
    const cuenta = await crearCuentaDesechable(ctx, '1-2');
    const r1 = await intentar(ctx, cuenta.correo);
    expect(r1.status).toBe(401);
    expect(r1.headers['retry-after']).toBeUndefined();
    const r2 = await intentar(ctx, cuenta.correo);
    expect(r2.status).toBe(401);
    expect(r2.headers['retry-after']).toBeUndefined();

    const fila = await intentosFallidosDe(ctx, cuenta.idUsuario);
    expect(fila.intentos_fallidos).toBe(2);
    expect(fila.bloqueado_hasta).toBeNull();
  });

  test('CP-95 el 3er intento activa 1 minuto de espera; la contraseña correcta se rechaza mientras dura, sin contar como intento', async () => {
    const cuenta = await crearCuentaDesechable(ctx, '3');
    await intentar(ctx, cuenta.correo);
    await intentar(ctx, cuenta.correo);
    const r3 = await intentar(ctx, cuenta.correo);
    expect(r3.status).toBe(429);
    expect(Number(r3.headers['retry-after'])).toBe(60);

    const eventos = await ctx.mongoDb.collection('bitacora_eventos')
      .find({ 'entidad.codigo': String(cuenta.idUsuario), tipo: 'CUENTA_BLOQUEADA_TEMPORAL' }).toArray();
    expect(eventos).toHaveLength(1);
    expect(eventos[0].detalle).toEqual({ intentosFallidos: 3, minutosEspera: 1 });

    // Durante la espera, hasta la contraseña correcta se rechaza con el mismo aviso, y no cuenta como intento nuevo
    const conClaveCorrecta = await intentar(ctx, cuenta.correo, cuenta.contrasena);
    expect(conClaveCorrecta.status).toBe(429);
    expect(Number(conClaveCorrecta.headers['retry-after'])).toBeGreaterThan(50);
    expect(Number(conClaveCorrecta.headers['retry-after'])).toBeLessThanOrEqual(60);
    expect((await intentosFallidosDe(ctx, cuenta.idUsuario)).intentos_fallidos).toBe(3);

    // La espera "termina" (simulada): el contador NO se reinicia solo porque venció
    await simularEsperaVencida(ctx, cuenta.idUsuario);
    expect((await intentosFallidosDe(ctx, cuenta.idUsuario)).intentos_fallidos).toBe(3);

    // Ya sin espera activa, un ingreso correcto sí reinicia el contador a 0
    const exito = await intentar(ctx, cuenta.correo, cuenta.contrasena);
    expect(exito.status).toBe(200);
    const fila = await intentosFallidosDe(ctx, cuenta.idUsuario);
    expect(fila.intentos_fallidos).toBe(0);
    expect(fila.bloqueado_hasta).toBeNull();
  });

  test('CP-96 escalada completa: 4º 5 min, 5º 15 min, 6º 1 h, 7º 6 h, 8º 24 h, y el tope se mantiene en el 9º', async () => {
    const cuenta = await crearCuentaDesechable(ctx, 'escalada');
    const minutosEsperados = [1, 5, 15, 60, 360, 1440, 1440]; // intentos 3º al 9º
    const obtenidos = [];
    for (let intento = 1; intento <= 9; intento += 1) {
      const r = await intentar(ctx, cuenta.correo);
      if (intento <= 2) {
        expect(r.status).toBe(401);
      } else {
        expect(r.status).toBe(429);
        obtenidos.push(Number(r.headers['retry-after']));
        await simularEsperaVencida(ctx, cuenta.idUsuario); // deja al siguiente intento cruzar su propio umbral
      }
    }
    expect(obtenidos).toEqual(minutosEsperados.map((m) => m * 60));
  });

  test('CP-97 un enlace de restablecimiento reinicia el contador y la espera (rescate de Administración)', async () => {
    const cuenta = await crearCuentaDesechable(ctx, 'rescate');
    const koto = await ctx.iniciarSesion('koto');
    await intentar(ctx, cuenta.correo);
    await intentar(ctx, cuenta.correo);
    const r3 = await intentar(ctx, cuenta.correo);
    expect(r3.status).toBe(429); // espera de 1 minuto activa

    const enlace = await koto.post(`/api/usuarios/${cuenta.idUsuario}/restablecimiento`);
    expect(enlace.status).toBe(201);
    const nueva = `Nueva-${crypto.randomBytes(9).toString('base64url')}`;
    const restablecer = await request(ctx.app).post('/api/auth/restablecer').send({ token: enlace.body.token, nueva });
    expect(restablecer.status).toBe(204);

    const fila = await intentosFallidosDe(ctx, cuenta.idUsuario);
    expect(fila.intentos_fallidos).toBe(0);
    expect(fila.bloqueado_hasta).toBeNull();

    const ingreso = await intentar(ctx, cuenta.correo, nueva);
    expect(ingreso.status).toBe(200);
  });

  test('CP-98 el mensaje de credenciales incorrectas es exactamente el mismo para correo inexistente y contraseña errónea', async () => {
    const cuenta = await crearCuentaDesechable(ctx, 'enumeracion');
    const inexistente = await intentar(ctx, 'nadie-qa-bloqueo@kotoduo.test');
    const incorrecta = await intentar(ctx, cuenta.correo);
    expect(inexistente.status).toBe(401);
    expect(incorrecta.status).toBe(401);
    expect(inexistente.body).toEqual(incorrecta.body);
    expect(incorrecta.body.error).toBe(
      'Correo o contraseña incorrectos. Si fallas varias veces, tu cuenta se bloquea temporalmente y cada vez por más tiempo.',
    );
  });
});
