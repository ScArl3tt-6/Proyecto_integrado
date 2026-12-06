'use strict';
const express = require('express');
const { z } = require('zod');
const { autorizar, autorizarAlguno, validar } = require('../../middleware/seguridad');
const { SIN_ETIQUETAS, MENSAJE_SIN_ETIQUETAS } = require('../../dominio/textoSeguro');

const codigoTrabajo = z.string().regex(/^KT-\d{4}-\d{4}$/);
const estados = z.enum(['SOLICITADO', 'EN_DISENO', 'PENDIENTE_APROBACION', 'EN_PRODUCCION', 'DETENIDO', 'TERMINADO']);
const areas = z.enum(['Ventas', 'Diseño', 'Bordado', 'Sublimación', 'Letreros', 'Grabado', 'Impresión gran formato', 'Administración']);

// strictObject: cualquier campo no declarado (por ejemplo, teléfono del cliente o monto) se rechaza
const esquemaSolicitud = z.strictObject({
  idTipo: z.number().int().positive(),
  descripcion: z.string().trim().min(5).max(300).regex(SIN_ETIQUETAS, MENSAJE_SIN_ETIQUETAS),
  cantidad: z.number().int().min(1).max(100000),
  fechaCompromiso: z.iso.date(),
});
const esquemaPaginacion = z.strictObject({
  pagina: z.coerce.number().int().min(1).max(500).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(20),
  // Fase C de la revisión de UX por perfil (Prompt 4, 06-12-2026): casilla opcional "Solo
  // atrasados" en "Mis actividades". Solo se declara el valor "true" (ausente = sin filtro): no
  // hace falta un "false" explícito, igual que "conEtapas" más abajo.
  soloAtrasados: z.literal('true').optional(),
});
// Mismo orden en todas las listas de trabajos de la app (punto 3 de la revisión del equipo,
// 20-11-2026): "entrega_proxima" por fecha_compromiso, "recientes"/"antiguos" por creado_en.
const ordenes = z.enum(['entrega_proxima', 'recientes', 'antiguos']);
const esquemaListado = z.strictObject({
  estado: estados.optional(),
  area: areas.optional(),
  busqueda: z.string().trim().min(1).max(60).optional(),
  // Rango de fecha comprometida (Fase A de la revisión de UX, Prompt 4, 05-12-2026): "Mis
  // solicitudes" lo pidió para acotar listas largas a un período de entrega.
  fechaDesde: z.iso.date().optional(),
  fechaHasta: z.iso.date().optional(),
  orden: ordenes.default('entrega_proxima'),
  pagina: z.coerce.number().int().min(1).max(500).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(20),
  // Línea de tiempo de etapas por trabajo (punto 9 de la revisión del equipo, 19-11-2026): opcional
  // porque solo "Mis solicitudes" la necesita; para el resto es peso de más en la respuesta.
  conEtapas: z.coerce.boolean().optional(),
}).refine((d) => !d.fechaDesde || !d.fechaHasta || d.fechaDesde <= d.fechaHasta, { path: ['fechaHasta'], message: 'La fecha final debe ser igual o posterior a la inicial' });
const esquemaMotivo = z.strictObject({ motivo: z.string().trim().min(5).max(300).regex(SIN_ETIQUETAS, MENSAJE_SIN_ETIQUETAS) });
const esquemaMaterial = z.strictObject({
  idMaterial: z.number().int().positive(),
  cantidad: z.number().positive().max(100000),
  medida: z.string().trim().min(1).max(60).optional(),
});
const esquemaParamsTrabajo =z.strictObject({ codigo: codigoTrabajo });
const esquemaParamsEtapa = z.strictObject({ codigo: codigoTrabajo, orden: z.coerce.number().int().min(1).max(20) });
const PERMISOS_VER_TRABAJOS = ['TRABAJO_VER_PROPIOS', 'TRABAJO_VER_DISENO', 'TRABAJO_VER_TODOS'];

function rutasTrabajos({ trabajos }) {
  const r = express.Router();

  r.post('/', autorizar('TRABAJO_CREAR'), validar(esquemaSolicitud), async (req, res) => {
    res.status(201).json(await trabajos.registrarSolicitud(req.usuario, req.datos.body));
  });

  r.get('/mis-actividades', autorizar('TRABAJO_VER_AREA'), validar(esquemaPaginacion, 'query'), async (req, res) => {
    res.json(await trabajos.actividadesDeMiArea(req.usuario, req.datos.query));
  });

  r.get('/', autorizarAlguno(...PERMISOS_VER_TRABAJOS), validar(esquemaListado, 'query'), async (req, res) => {
    res.json(await trabajos.listar(req.usuario, req.datos.query));
  });

  r.get('/:codigo', autorizarAlguno(...PERMISOS_VER_TRABAJOS), validar(esquemaParamsTrabajo, 'params'), async (req, res) => {
    res.json(await trabajos.detalle(req.usuario, req.datos.params.codigo));
  });

  // Punto 2 de la revisión del equipo (19-11-2026): historial humano dentro del detalle de un
  // trabajo; también accesible a Operario (acotado a su área, ver historialDeTrabajo), que no tiene
  // ruta al detalle general.
  r.get('/:codigo/historial', autorizarAlguno(...PERMISOS_VER_TRABAJOS, 'TRABAJO_VER_AREA'), validar(esquemaParamsTrabajo, 'params'), async (req, res) => {
    res.json(await trabajos.historialDeTrabajo(req.usuario, req.datos.params.codigo));
  });

  r.post('/:codigo/detener', autorizar('TRABAJO_DETENER'), validar(esquemaParamsTrabajo, 'params'), validar(esquemaMotivo), async (req, res) => {
    res.json(await trabajos.detener(req.usuario, req.datos.params.codigo, req.datos.body.motivo));
  });

  r.post('/:codigo/reanudar', autorizar('TRABAJO_DETENER'), validar(esquemaParamsTrabajo, 'params'), async (req, res) => {
    res.json(await trabajos.reanudar(req.usuario, req.datos.params.codigo));
  });

  r.post('/:codigo/tomar-diseno', autorizar('DISENO_ENVIAR'), validar(esquemaParamsTrabajo, 'params'), async (req, res) => {
    res.json(await trabajos.tomarParaDiseno(req.usuario, req.datos.params.codigo));
  });

  r.post('/:codigo/etapas/:orden/comenzar', autorizar('ETAPA_AVANZAR'), validar(esquemaParamsEtapa, 'params'), async (req, res) => {
    const { codigo, orden } = req.datos.params;
    res.json(await trabajos.comenzarEtapa(req.usuario, codigo, orden));
  });

  r.post('/:codigo/etapas/:orden/completar', autorizar('ETAPA_AVANZAR'), validar(esquemaParamsEtapa, 'params'), async (req, res) => {
    const { codigo, orden } = req.datos.params;
    res.json(await trabajos.completarEtapa(req.usuario, codigo, orden));
  });

  r.post('/:codigo/etapas/:orden/liberar', autorizar('ETAPA_LIBERAR'), validar(esquemaParamsEtapa, 'params'), async (req, res) => {
    const { codigo, orden } = req.datos.params;
    res.json(await trabajos.liberarEtapa(req.usuario, codigo, orden));
  });

  r.get('/:codigo/materiales', autorizar('MATERIAL_VER'), validar(esquemaParamsTrabajo, 'params'), async (req, res) => {
    res.json(await trabajos.materiales(req.usuario, req.datos.params.codigo));
  });

  r.post('/:codigo/materiales', autorizar('MATERIAL_REGISTRAR'), validar(esquemaParamsTrabajo, 'params'), validar(esquemaMaterial), async (req, res) => {
    res.status(201).json(await trabajos.registrarMaterial(req.usuario, req.datos.params.codigo, req.datos.body));
  });

  return r;
}

module.exports = { rutasTrabajos, esquemaSolicitud };
