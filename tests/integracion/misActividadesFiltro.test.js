'use strict';
const { crearContexto, CABECERAS, fechaEnDias } = require('../contexto');

// Fase C de la revisión de UX por perfil (Prompt 4, 06-12-2026): Operario pidió poder acotar "Mis
// actividades" a solo lo atrasado cuando hay varias páginas (HALLAZGOS_UX.md lo deja como
// "opcional, esfuerzo bajo").
describe('"Mis actividades" admite la casilla "Solo atrasados"', () => {
  let ctx; let jorge; let valentina; let marcela; let luis;
  let codigoAtrasado; let codigoNoAtrasado;

  async function crearHastaProduccion(descripcion, fechaCompromiso) {
    const { body: { codigo } } = await jorge.post('/api/trabajos', { idTipo: 1, descripcion, cantidad: 5, fechaCompromiso });
    await valentina.post(`/api/trabajos/${codigo}/tomar-diseno`);
    const { body: { idDiseno } } = await valentina.post(`/api/disenos/trabajos/${codigo}`, {
      archivos: [{ nombre: 'diseno.pdf', tipoMime: 'application/pdf', contenidoBase64: CABECERAS.pdf }],
    });
    await marcela.post(`/api/disenos/${idDiseno}/decision`, { decision: 'APROBADO' });
    return codigo;
  }

  beforeAll(async () => {
    ctx = await crearContexto();
    [jorge, valentina, marcela, luis] = await Promise.all(['jorge', 'valentina', 'marcela', 'luis'].map((u) => ctx.iniciarSesion(u)));
    codigoAtrasado = await crearHastaProduccion('Gorros bordados con entrega vencida', fechaEnDias(-3));
    codigoNoAtrasado = await crearHastaProduccion('Gorros bordados con entrega futura', fechaEnDias(10));
  });
  afterAll(async () => ctx.cerrar());

  test('CP-107 "soloAtrasados" deja solo los trabajos cuya fecha comprometida ya pasó', async () => {
    const sinFiltro = await luis.get('/api/trabajos/mis-actividades?limite=50');
    expect(sinFiltro.status).toBe(200);
    expect(sinFiltro.body.map((a) => a.codigo).sort()).toEqual([codigoAtrasado, codigoNoAtrasado].sort());
    expect(sinFiltro.body.find((a) => a.codigo === codigoAtrasado).atrasado).toBe(true);
    expect(sinFiltro.body.find((a) => a.codigo === codigoNoAtrasado).atrasado).toBe(false);

    const conFiltro = await luis.get('/api/trabajos/mis-actividades?limite=50&soloAtrasados=true');
    expect(conFiltro.body.map((a) => a.codigo)).toEqual([codigoAtrasado]);

    expect((await luis.get('/api/trabajos/mis-actividades?soloAtrasados=false')).status).toBe(400); // solo se declara "true" (ausente = sin filtro)
  });

  // DEF (revisión del equipo, 11-12-2026): "Solo atrasados" ayuda a elegir qué etapa SIN TOMAR
  // conviene priorizar; una vez tomada deja de ser candidata a elegir, así que debe desaparecer de
  // esta vista filtrada aunque la fecha siga vencida (sigue visible en la lista sin filtro).
  test('CP-108 una etapa atrasada deja de aparecer con "soloAtrasados" apenas alguien la toma', async () => {
    await luis.post(`/api/trabajos/${codigoAtrasado}/etapas/1/comenzar`);

    const conFiltro = await luis.get('/api/trabajos/mis-actividades?limite=50&soloAtrasados=true');
    expect(conFiltro.body.map((a) => a.codigo)).not.toContain(codigoAtrasado);

    const sinFiltro = await luis.get('/api/trabajos/mis-actividades?limite=50');
    const fila = sinFiltro.body.find((a) => a.codigo === codigoAtrasado);
    expect(fila).toBeDefined();
    expect(fila.atrasado).toBe(true);
    expect(fila.id_responsable).toBe(ctx.usuarios.luis.idUsuario);
  });
});
