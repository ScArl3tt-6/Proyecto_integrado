'use strict';
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { crearContexto, CABECERAS, fechaEnDias } = require('../contexto');

describe('Pruebas de seguridad (amenazas de la sección 7.4)', () => {
  let ctx; let jorge; let valentina; let marcela; let camila; let koto; let codigoBordado;

  beforeAll(async () => {
    ctx = await crearContexto();
    [jorge, valentina, marcela, camila, koto] = await Promise.all(
      ['jorge', 'valentina', 'marcela', 'camila', 'koto'].map((u) => ctx.iniciarSesion(u)),
    );
    // Trabajo de bordado aprobado y en producción, para probar el acceso desde otra área
    codigoBordado = (await jorge.post('/api/trabajos', { idTipo: 1, descripcion: 'Gorros bordados colegio', cantidad: 60, fechaCompromiso: fechaEnDias(8) })).body.codigo;
    await valentina.post(`/api/trabajos/${codigoBordado}/tomar-diseno`);
    const { body: { idDiseno } } = await valentina.post(`/api/disenos/trabajos/${codigoBordado}`, {
      archivos: [{ nombre: 'insignia.png', tipoMime: 'image/png', contenidoBase64: CABECERAS.png }],
    });
    await marcela.post(`/api/disenos/${idDiseno}/decision`, { decision: 'APROBADO' });
  });
  afterAll(async () => ctx.cerrar());

  test('CP-17 inyección SQL: la entrada maliciosa se rechaza o se almacena como texto', async () => {
    const login = await request(ctx.app).post('/api/auth/login').send({ correo: "' OR '1'='1' --", contrasena: 'x' });
    expect(login.status).toBe(400);

    const carga = "Poleras'); DROP TABLE trabajo; --";
    const res = await jorge.post('/api/trabajos', { idTipo: 2, descripcion: carga, cantidad: 5, fechaCompromiso: fechaEnDias(5) });
    expect(res.status).toBe(201);
    const { rows } = await ctx.pg.query('SELECT descripcion FROM trabajo WHERE codigo = $1', [res.body.codigo]);
    expect(rows[0].descripcion).toBe(carga);
    expect((await ctx.pg.query("SELECT to_regclass('public.trabajo') AS t")).rows[0].t).toBe('trabajo');
  });

  test('CP-18 inyección NoSQL: operadores de MongoDB en lugar de texto se rechazan', async () => {
    const res = await request(ctx.app).post('/api/auth/login').send({ correo: { $ne: null }, contrasena: { $gt: '' } });
    expect(res.status).toBe(400);
    expect(res.body.campos).toEqual(expect.arrayContaining(['correo', 'contrasena']));
  });

  test('CP-19 sin sesión o con token alterado no se accede a la API', async () => {
    expect((await request(ctx.app).get('/api/panel')).status).toBe(401);
    const tokenNone = jwt.sign({ sid: 'x' }, '', { algorithm: 'none', subject: '1', issuer: 'sst-kotoduo' });
    const conNone = await request(ctx.app).get('/api/panel').set('Cookie', `sst_acceso=${tokenNone}`);
    expect(conNone.status).toBe(401);
    const tokenFalso = jwt.sign({ sid: 'x' }, 'secreto-adivinado-por-un-atacante-123456', { subject: '1', issuer: 'sst-kotoduo' });
    expect((await request(ctx.app).get('/api/panel').set('Cookie', `sst_acceso=${tokenFalso}`)).status).toBe(401);
  });

  test('CP-20 CSRF: una operación sin el token anti-CSRF se rechaza', async () => {
    const res = await jorge.agente.post('/api/trabajos').send({ idTipo: 1, descripcion: 'Solicitud desde sitio externo', cantidad: 1, fechaCompromiso: fechaEnDias(2) });
    expect(res.status).toBe(403);
    const otroToken = await jorge.agente.post('/api/trabajos').set('X-CSRF-Token', 'token-inventado').send({});
    expect(otroToken.status).toBe(403);
  });

  test('CP-21 control de acceso por rol (RBAC) y separación de funciones', async () => {
    expect((await camila.post('/api/trabajos', { idTipo: 1, descripcion: 'Intento de operario', cantidad: 1, fechaCompromiso: fechaEnDias(2) })).status).toBe(403);
    expect((await jorge.post('/api/disenos/1/decision', { decision: 'APROBADO' })).status).toBe(403);
    expect((await koto.post('/api/disenos/1/decision', { decision: 'APROBADO' })).status).toBe(403);
    expect((await jorge.get('/api/panel')).status).toBe(403);
    expect((await valentina.patch(`/api/usuarios/${ctx.usuarios.valentina.idUsuario}/perfil`, { rol: 'ADMINISTRADOR' })).status).toBe(403);
  });

  test('CP-22 un operario no puede avanzar etapas de otra área modificando la URL', async () => {
    const res = await camila.post(`/api/trabajos/${codigoBordado}/etapas/1/completar`);
    expect(res.status).toBe(403);
    const { rows } = await ctx.pg.query(
      `SELECT et.estado FROM etapa_trabajo et JOIN trabajo t ON t.id_trabajo = et.id_trabajo WHERE t.codigo = $1 AND et.orden = 1`, [codigoBordado]);
    expect(rows[0].estado).toBe('EN_CURSO');
  });

  // DEF-59 (05-12-2026): el bloqueo fijo de 5 intentos/15 minutos se reemplazó por una espera
  // progresiva (tabla completa y cada regla de negocio en tests/seguridad/bloqueoProgresivo.test.js).
  // Esta prueba conserva solo lo esencial de la CP-23 original: el mensaje no distingue cuenta
  // inexistente de contraseña errónea, y tres fallos activan la primera espera (1 minuto), que
  // rechaza incluso la contraseña correcta mientras dura.
  test('CP-23 fuerza bruta: el mensaje no revela si la cuenta existe; 3 fallos activan la primera espera', async () => {
    const { correo, contrasena } = ctx.usuarios.valentina;
    const inexistente = await request(ctx.app).post('/api/auth/login').send({ correo: 'nadie@kotoduo.test', contrasena: 'cualquier-cosa' });
    const incorrecta = await request(ctx.app).post('/api/auth/login').send({ correo, contrasena: 'clave-incorrecta-1' });
    expect(inexistente.status).toBe(401);
    expect(inexistente.body).toEqual(incorrecta.body);
    expect(incorrecta.body.error).toBe(
      'Correo o contraseña incorrectos. Si fallas varias veces, tu cuenta se bloquea temporalmente y cada vez por más tiempo.',
    );

    await request(ctx.app).post('/api/auth/login').send({ correo, contrasena: 'clave-incorrecta-2' });
    const tercero = await request(ctx.app).post('/api/auth/login').send({ correo, contrasena: 'clave-incorrecta-3' });
    expect(tercero.status).toBe(429);
    expect(Number(tercero.headers['retry-after'])).toBe(60);

    // Incluso la contraseña correcta se rechaza mientras la espera está activa
    const conClaveCorrecta = await request(ctx.app).post('/api/auth/login').send({ correo, contrasena });
    expect(conClaveCorrecta.status).toBe(429);

    const eventos = await ctx.mongoDb.collection('bitacora_eventos').find({ 'entidad.codigo': String(ctx.usuarios.valentina.idUsuario) }).toArray();
    expect(eventos.map((e) => e.tipo)).toEqual(expect.arrayContaining(['CUENTA_BLOQUEADA_TEMPORAL', 'ACCESO_BLOQUEADO']));
  });

  test('CP-24 asignación masiva: la solicitud rechaza datos de contacto o de pago del cliente (RF-01)', async () => {
    const res = await jorge.post('/api/trabajos', {
      idTipo: 1, descripcion: 'Poleras bordadas', cantidad: 10, fechaCompromiso: fechaEnDias(4),
      telefonoCliente: '+56 9 1234 5678', montoTotal: 250000, estado: 'TERMINADO',
    });
    expect(res.status).toBe(400);
    expect(res.body.campos).toEqual(['(general)']);
  });

  // HM-01 (Informe 3 / pruebas manuales, 21-11-2026): antes, un "<" o ">" se guardaba tal cual
  // como texto plano (seguro en esta app porque el navegador nunca usa innerHTML, ver web/js/ui.js)
  // y esta prueba comprobaba exactamente eso. El docente pidió un control más estricto: el
  // servidor debe RECHAZAR esos caracteres en el borde, no solo guardarlos a salvo. Reemplaza la
  // prueba anterior (ya no aplica: ese comentario ahora da 400, no 201).
  test('CP-25 XSS: el servidor rechaza "<"/">" en campos de texto libre, con cabeceras de protección', async () => {
    const codigo = (await jorge.post('/api/trabajos', { idTipo: 5, descripcion: 'Pendón evento', cantidad: 2, fechaCompromiso: fechaEnDias(6) })).body.codigo;
    await valentina.post(`/api/trabajos/${codigo}/tomar-diseno`);
    const carga = '<img src=x onerror="alert(document.cookie)">';
    const envio = await valentina.post(`/api/disenos/trabajos/${codigo}`, {
      archivos: [{ nombre: 'pendon.pdf', tipoMime: 'application/pdf', contenidoBase64: CABECERAS.pdf }], comentario: carga,
    });
    expect(envio.status).toBe(400);
    expect(envio.body.campos).toEqual(['comentario']);
    expect(envio.headers['content-type']).toMatch(/application\/json/);
    expect(envio.headers['content-security-policy']).toContain("script-src 'self'");
    expect(envio.headers['x-content-type-options']).toBe('nosniff');
    expect(envio.headers['x-powered-by']).toBeUndefined();
  });

  // HM-01, continuación: el mismo control en cada campo de texto libre que el docente nombró
  // (descripción, comentario, motivo —dos endpoints distintos—, nombre y especificaciones), cada
  // uno con su propio nombre de campo en la respuesta, nunca un 201 silencioso.
  test('HM-01 "<"/">" se rechaza en descripción, motivo (detener y rechazar diseño), nombre y especificaciones', async () => {
    const carga = '<script>alert(1)</script>';

    const solicitud = await jorge.post('/api/trabajos', { idTipo: 1, descripcion: carga, cantidad: 1, fechaCompromiso: fechaEnDias(5) });
    expect(solicitud.status).toBe(400);
    expect(solicitud.body.campos).toEqual(['descripcion']);

    const codigo = (await jorge.post('/api/trabajos', { idTipo: 1, descripcion: 'Gorros para HM-01', cantidad: 3, fechaCompromiso: fechaEnDias(5) })).body.codigo;
    await valentina.post(`/api/trabajos/${codigo}/tomar-diseno`);

    const propuestaConEspecificaciones = await valentina.post(`/api/disenos/trabajos/${codigo}`, {
      archivos: [{ nombre: 'gorro.pdf', tipoMime: 'application/pdf', contenidoBase64: CABECERAS.pdf }],
      especificaciones: { tecnica: carga },
    });
    expect(propuestaConEspecificaciones.status).toBe(400);
    expect(propuestaConEspecificaciones.body.campos).toEqual(['especificaciones.tecnica']);

    const propuesta = await valentina.post(`/api/disenos/trabajos/${codigo}`, {
      archivos: [{ nombre: 'gorro.pdf', tipoMime: 'application/pdf', contenidoBase64: CABECERAS.pdf }],
    });
    expect(propuesta.status).toBe(201);

    const rechazo = await marcela.post(`/api/disenos/${propuesta.body.idDiseno}/decision`, { decision: 'RECHAZADO', motivo: carga });
    expect(rechazo.status).toBe(400);
    expect(rechazo.body.campos).toEqual(['motivo']);

    const detener = await marcela.post(`/api/trabajos/${codigoBordado}/detener`, { motivo: carga });
    expect(detener.status).toBe(400);
    expect(detener.body.campos).toEqual(['motivo']);

    const nuevoUsuario = await koto.post('/api/usuarios', { nombre: carga, correo: 'hm01@kotoduo.test', rol: 'VENDEDOR', area: 'Ventas' });
    expect(nuevoUsuario.status).toBe(400);
    expect(nuevoUsuario.body.campos).toEqual(['nombre']);
  });

  test('CP-26 carga de archivos: se rechazan SVG y archivos con firma falsa', async () => {
    const codigo = (await jorge.post('/api/trabajos', { idTipo: 4, descripcion: 'Trofeos grabados', cantidad: 12, fechaCompromiso: fechaEnDias(9) })).body.codigo;
    await valentina.post(`/api/trabajos/${codigo}/tomar-diseno`);
    const svg = await valentina.post(`/api/disenos/trabajos/${codigo}`, { archivos: [{ nombre: 'logo.svg', tipoMime: 'image/svg+xml', contenidoBase64: CABECERAS.svg }] });
    expect(svg.status).toBe(400);
    const falso = await valentina.post(`/api/disenos/trabajos/${codigo}`, { archivos: [{ nombre: 'trofeo.pdf', tipoMime: 'application/pdf', contenidoBase64: CABECERAS.png }] });
    expect(falso.status).toBe(400);
    expect(falso.body.error).toMatch(/no corresponde al tipo declarado/);
  });

  test('CP-27 los errores no exponen detalles internos', async () => {
    const res = await jorge.agente.post('/api/trabajos').set('X-CSRF-Token', 'x').set('Content-Type', 'application/json').send('{"idTipo": 1,');
    expect([400, 403]).toContain(res.status);
    const malformado = await request(ctx.app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"correo":');
    expect(malformado.status).toBe(400);
    expect(JSON.stringify(malformado.body)).not.toMatch(/at .*\.js|SyntaxError|stack/i);
    const inexistente = await koto.get('/api/ruta-que-no-existe');
    expect(inexistente.status).toBe(404);
  });
});
