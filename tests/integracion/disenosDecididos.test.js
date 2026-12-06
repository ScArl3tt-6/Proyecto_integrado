'use strict';
const { crearContexto, CABECERAS, fechaEnDias } = require('../contexto');

// Fase A de la revisión de UX por perfil (Prompt 4, 05-12-2026): Producción señaló que
// "Aprobaciones" solo mostraba propuestas pendientes, sin forma de revisar una decisión ya tomada
// (aprobada o rechazada). GET /api/disenos/decididos agrega ese historial, con el mismo patrón de
// búsqueda/orden/paginación que ya tenía /pendientes (DEF-12/Parte B), ordenado por fecha de decisión.
describe('Historial de decisiones de diseño ya tomadas', () => {
  let ctx; let jorge; let valentina; let marcela;
  let codigoRechazado; let idDisenoRechazado;
  let codigoAprobado; let idDisenoAprobado;

  beforeAll(async () => {
    ctx = await crearContexto();
    [jorge, valentina, marcela] = await Promise.all(['jorge', 'valentina', 'marcela'].map((u) => ctx.iniciarSesion(u)));

    codigoRechazado = (await jorge.post('/api/trabajos', {
      idTipo: 3, descripcion: 'Letrero rechazado para pruebas de historial', cantidad: 1, fechaCompromiso: fechaEnDias(20),
    })).body.codigo;
    await valentina.post(`/api/trabajos/${codigoRechazado}/tomar-diseno`);
    idDisenoRechazado = (await valentina.post(`/api/disenos/trabajos/${codigoRechazado}`, {
      archivos: [{ nombre: 'letrero.pdf', tipoMime: 'application/pdf', contenidoBase64: CABECERAS.pdf }],
    })).body.idDiseno;
    await marcela.post(`/api/disenos/${idDisenoRechazado}/decision`, { decision: 'RECHAZADO', motivo: 'Medidas incorrectas para la fachada' });

    codigoAprobado = (await jorge.post('/api/trabajos', {
      idTipo: 1, descripcion: 'Poleras aprobadas para pruebas de historial', cantidad: 10, fechaCompromiso: fechaEnDias(15),
    })).body.codigo;
    await valentina.post(`/api/trabajos/${codigoAprobado}/tomar-diseno`);
    idDisenoAprobado = (await valentina.post(`/api/disenos/trabajos/${codigoAprobado}`, {
      archivos: [{ nombre: 'poleras.pdf', tipoMime: 'application/pdf', contenidoBase64: CABECERAS.pdf }],
    })).body.idDiseno;
    await marcela.post(`/api/disenos/${idDisenoAprobado}/decision`, { decision: 'APROBADO' });
  });
  afterAll(async () => ctx.cerrar());

  test('CP-99 trae aprobados y rechazados, con quién decidió y cuándo; diseño no tiene permiso', async () => {
    const vista = await marcela.get('/api/disenos/decididos?limite=50');
    expect(vista.status).toBe(200);
    expect(vista.body.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ idDiseno: idDisenoRechazado, codigo: codigoRechazado, decision: 'RECHAZADO', aprobador: 'Marcela Fuentes', motivo: 'Medidas incorrectas para la fachada' }),
      expect.objectContaining({ idDiseno: idDisenoAprobado, codigo: codigoAprobado, decision: 'APROBADO', aprobador: 'Marcela Fuentes', motivo: null }),
    ]));

    expect((await valentina.get('/api/disenos/decididos')).status).toBe(403);
  });

  test('CP-100 no incluye propuestas todavía pendientes de decisión', async () => {
    const codigoPendiente = (await jorge.post('/api/trabajos', {
      idTipo: 1, descripcion: 'Pedido todavía pendiente de decisión', cantidad: 5, fechaCompromiso: fechaEnDias(12),
    })).body.codigo;
    await valentina.post(`/api/trabajos/${codigoPendiente}/tomar-diseno`);
    await valentina.post(`/api/disenos/trabajos/${codigoPendiente}`, {
      archivos: [{ nombre: 'pendiente.pdf', tipoMime: 'application/pdf', contenidoBase64: CABECERAS.pdf }],
    });

    const vista = await marcela.get('/api/disenos/decididos?limite=50');
    expect(vista.body.items.some((p) => p.codigo === codigoPendiente)).toBe(false);
  });

  test('CP-101 filtra por decisión, admite búsqueda por código/descripción y pagina', async () => {
    const soloAprobados = await marcela.get('/api/disenos/decididos?decision=APROBADO&limite=50');
    expect(soloAprobados.body.items.every((p) => p.decision === 'APROBADO')).toBe(true);
    expect(soloAprobados.body.items.some((p) => p.codigo === codigoAprobado)).toBe(true);
    expect(soloAprobados.body.items.some((p) => p.codigo === codigoRechazado)).toBe(false);

    const soloRechazados = await marcela.get('/api/disenos/decididos?decision=RECHAZADO&limite=50');
    expect(soloRechazados.body.items.every((p) => p.decision === 'RECHAZADO')).toBe(true);

    const porCodigo = await marcela.get(`/api/disenos/decididos?busqueda=${codigoAprobado}`);
    expect(porCodigo.body.items.map((p) => p.codigo)).toEqual([codigoAprobado]);

    const decisionInvalida = await marcela.get('/api/disenos/decididos?decision=OTRA');
    expect(decisionInvalida.status).toBe(400);

    const primeraPagina = await marcela.get('/api/disenos/decididos?limite=1&pagina=1');
    expect(primeraPagina.body.items).toHaveLength(1);
    expect(primeraPagina.body.total).toBeGreaterThan(1);
  });

  test('CP-102 ordena por fecha de decisión: "recientes" trae lo último decidido primero', async () => {
    const recientes = await marcela.get('/api/disenos/decididos?orden=recientes&limite=50');
    const antiguos = await marcela.get('/api/disenos/decididos?orden=antiguos&limite=50');
    const idsRecientes = recientes.body.items.map((p) => p.idDiseno);
    const idsAntiguos = antiguos.body.items.map((p) => p.idDiseno);
    expect(idsRecientes).toEqual([...idsAntiguos].reverse());
    expect(idsAntiguos[0]).toBe(idDisenoRechazado); // el primero en decidirse, en beforeAll
  });
});
