'use strict';
const { crearContexto, fechaEnDias } = require('../contexto');

describe('Pruebas de integración - archivo real de una propuesta de diseño en GridFS (Fase 1)', () => {
  let ctx; let jorge; let valentina; let marcela;
  let codigo; let idDiseno; let archivoId;
  let contenidoReal;

  beforeAll(async () => {
    ctx = await crearContexto();
    [jorge, valentina, marcela] = await Promise.all(['jorge', 'valentina', 'marcela'].map((u) => ctx.iniciarSesion(u)));

    // Contenido real, no solo la firma: así la comparación byte a byte de CP-52 demuestra que se
    // guardó el archivo completo en GridFS, no solo sus primeros bytes (como antes de esta fase).
    const firmaPdf = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const relleno = Buffer.from('Logo bordado club deportivo, versión final aprobada. '.repeat(100));
    contenidoReal = Buffer.concat([firmaPdf, relleno]);

    const { body: trabajo } = await jorge.post('/api/trabajos', {
      idTipo: 1, descripcion: 'Poleras bordadas con logo nuevo', cantidad: 15, fechaCompromiso: fechaEnDias(10),
    });
    codigo = trabajo.codigo;
    await valentina.post(`/api/trabajos/${codigo}/tomar-diseno`);
    const envio = await valentina.post(`/api/disenos/trabajos/${codigo}`, {
      archivos: [{ nombre: 'logo_final.pdf', tipoMime: 'application/pdf', contenidoBase64: contenidoReal.toString('base64') }],
    });
    idDiseno = envio.body.idDiseno;
    const doc = await ctx.mongoDb.collection('propuestas_diseno').findOne({ idDiseno });
    archivoId = doc.archivos[0].archivoId;
  });
  afterAll(async () => ctx.cerrar());

  test('CP-52 producción descarga el archivo real y su contenido coincide byte a byte con lo subido por diseño', async () => {
    const res = await marcela.get(`/api/disenos/${idDiseno}/archivos/${archivoId}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(Buffer.compare(res.body, contenidoReal)).toBe(0);
    // Punto 6 de la revisión del equipo (19-11-2026): la vista previa va en un <iframe> de la misma
    // pantalla; el CSP general de la aplicación ("frame-ancestors 'none'") no debe bloquearla, pero
    // tampoco debe abrirse a cualquier sitio, solo al propio origen.
    expect(res.headers['content-security-policy']).toBe("frame-ancestors 'self'");
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  test('CP-53 rechaza descargar sin el permiso, un archivo de otro diseño, un diseño inexistente y un id con formato inválido', async () => {
    expect((await jorge.get(`/api/disenos/${idDiseno}/archivos/${archivoId}`)).status).toBe(403);

    const otro = await jorge.post('/api/trabajos', {
      idTipo: 1, descripcion: 'Otro trabajo sin relación', cantidad: 5, fechaCompromiso: fechaEnDias(10),
    });
    await valentina.post(`/api/trabajos/${otro.body.codigo}/tomar-diseno`);
    const envioOtro = await valentina.post(`/api/disenos/trabajos/${otro.body.codigo}`, {
      archivos: [{ nombre: 'otro.pdf', tipoMime: 'application/pdf', contenidoBase64: contenidoReal.toString('base64') }],
    });
    // archivoId real, pero pedido junto al idDiseno de OTRO trabajo: no debe entregarlo (protección contra IDOR)
    expect((await marcela.get(`/api/disenos/${idDiseno}/archivos/${archivoId.replace(/.$/, archivoId.at(-1) === '0' ? '1' : '0')}`)).status).toBe(404);
    expect((await marcela.get(`/api/disenos/${envioOtro.body.idDiseno}/archivos/${archivoId}`)).status).toBe(404);

    expect((await marcela.get(`/api/disenos/999999/archivos/${archivoId}`)).status).toBe(404);
    expect((await marcela.get(`/api/disenos/${idDiseno}/archivos/no-es-un-id-valido`)).status).toBe(400);
  });

  test('CP-54 (borde) si el trabajo no existe, no queda ningún archivo huérfano en GridFS', async () => {
    const antes = await ctx.mongoDb.collection('disenos.files').countDocuments();
    const res = await valentina.post('/api/disenos/trabajos/KT-2026-9999', {
      archivos: [{ nombre: 'huerfano.pdf', tipoMime: 'application/pdf', contenidoBase64: contenidoReal.toString('base64') }],
    });
    expect(res.status).toBe(404);
    expect(await ctx.mongoDb.collection('disenos.files').countDocuments()).toBe(antes);
  });

  test('CP-55 (DEF-11) acepta un nombre de archivo real con espacios y símbolos comunes (#, &, paréntesis)', async () => {
    const otro = await jorge.post('/api/trabajos', {
      idTipo: 1, descripcion: 'Trabajo para probar nombres de archivo reales', cantidad: 3, fechaCompromiso: fechaEnDias(10),
    });
    await valentina.post(`/api/trabajos/${otro.body.codigo}/tomar-diseno`);
    const res = await valentina.post(`/api/disenos/trabajos/${otro.body.codigo}`, {
      archivos: [{ nombre: '#foto final (v2) & boceto.pdf', tipoMime: 'application/pdf', contenidoBase64: contenidoReal.toString('base64') }],
    });
    expect(res.status).toBe(201);
  });

  test('CP-56 (DEF-11) un cuerpo con la forma antigua (tamanoBytes/cabeceraBase64, sin contenidoBase64) avisa que la página puede estar desactualizada', async () => {
    const res = await valentina.post(`/api/disenos/trabajos/${codigo}`, {
      archivos: [{ nombre: 'viejo.pdf', tipoMime: 'application/pdf', tamanoBytes: 250000, cabeceraBase64: contenidoReal.toString('base64').slice(0, 16) }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/recarga esta página/);
  });
});

// Despliegue en AWS (04-12-2026): API Gateway HTTP rechaza cuerpos de más de 10 MB, así que en la
// nube SST_ARCHIVO_MAX_MB baja de 15 a 9. Contexto propio con un límite chico para que la prueba
// sea rápida (no hace falta subir 9 MB de verdad para probar la configurabilidad).
describe('archivoMaxMb configurable (src/dominio/archivosDiseno.js, src/modulos/disenos/rutasDisenos.js)', () => {
  test('un archivo que supera el límite configurado se rechaza, aunque esté bajo los 15 MB por defecto', async () => {
    const ctxChico = await crearContexto({ entornoExtra: { archivoMaxMb: 1 } });
    try {
      const jorge = await ctxChico.iniciarSesion('jorge');
      const valentina = await ctxChico.iniciarSesion('valentina');
      const { body: trabajo } = await jorge.post('/api/trabajos', {
        idTipo: 1, descripcion: 'Prueba de límite de tamaño configurable', cantidad: 1, fechaCompromiso: fechaEnDias(10),
      });
      await valentina.post(`/api/trabajos/${trabajo.codigo}/tomar-diseno`);

      const firmaPdf = Buffer.from([0x25, 0x50, 0x44, 0x46]);
      const contenido = Buffer.concat([firmaPdf, Buffer.alloc(2 * 1024 * 1024)]); // 2 MB > 1 MB configurado
      const res = await valentina.post(`/api/disenos/trabajos/${trabajo.codigo}`, {
        archivos: [{ nombre: 'grande.pdf', tipoMime: 'application/pdf', contenidoBase64: contenido.toString('base64') }],
      });
      expect(res.status).toBe(400);
    } finally {
      await ctxChico.cerrar();
    }
  });

  test('GET /api/catalogos informa el límite configurado, para que la pantalla lo muestre y lo valide', async () => {
    const ctxChico = await crearContexto({ entornoExtra: { archivoMaxMb: 9 } });
    try {
      const jorge = await ctxChico.iniciarSesion('jorge');
      const res = await jorge.get('/api/catalogos');
      expect(res.status).toBe(200);
      expect(res.body.archivoMaxMb).toBe(9);
    } finally {
      await ctxChico.cerrar();
    }
  });
});
