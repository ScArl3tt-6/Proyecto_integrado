'use strict';
const { estaAtrasado } = require('../../dominio/flujoTrabajo');

// HU-06 / RF-06: panel general agrupado por estado, con área responsable y días en la etapa actual
function crearServicioPanel({ pg }) {
  // "busqueda" (Fase A de la revisión de UX, Prompt 4, 05-12-2026): Producción/Administración lo
  // pidieron para acotar el panel por código o descripción, igual que ya existe en otras listas.
  async function resumen(hoy = new Date(), { busqueda } = {}) {
    const condiciones = [];
    const valores = [];
    if (busqueda) {
      valores.push(`%${busqueda}%`);
      condiciones.push(`(t.codigo ILIKE $${valores.length} OR t.descripcion ILIKE $${valores.length})`);
    }
    const whereSql = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
    const { rows } = await pg.query(
      `SELECT t.codigo, t.descripcion, tt.nombre AS tipo, t.estado, t.fecha_compromiso, t.creado_en,
              COALESCE(a.nombre, CASE WHEN t.estado IN ('SOLICITADO','EN_DISENO') THEN 'Diseño'
                                      WHEN t.estado = 'PENDIENTE_APROBACION' THEN 'Producción (aprobación)' END) AS area_responsable,
              DATE_PART('day', now() - COALESCE(et.inicio, t.actualizado_en))::int AS dias_en_etapa
         FROM trabajo t
         JOIN tipo_trabajo tt ON tt.id_tipo = t.id_tipo
         LEFT JOIN etapa_trabajo et ON et.id_trabajo = t.id_trabajo AND et.estado = 'EN_CURSO'
         LEFT JOIN etapa_plantilla ep ON ep.id_etapa_plantilla = et.id_etapa_plantilla
         LEFT JOIN area a ON a.id_area = ep.id_area
        ${whereSql}
        ORDER BY t.fecha_compromiso ASC`,
      valores,
    );
    const trabajos = rows.map((r) => ({ ...r, atrasado: estaAtrasado(r, hoy) }));
    const grupos = { EN_CURSO: [], ATRASADO: [], DETENIDO: [], TERMINADO: [] };
    for (const t of trabajos) {
      if (t.estado === 'TERMINADO') grupos.TERMINADO.push(t);
      else if (t.estado === 'DETENIDO') grupos.DETENIDO.push(t);
      else if (t.atrasado) grupos.ATRASADO.push(t);
      else grupos.EN_CURSO.push(t);
    }
    const totales = Object.fromEntries(Object.entries(grupos).map(([k, v]) => [k, v.length]));
    return { totales, grupos };
  }
  return { resumen };
}

module.exports = { crearServicioPanel };
