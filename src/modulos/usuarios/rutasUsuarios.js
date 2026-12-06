'use strict';
const express = require('express');
const { z } = require('zod');
const { autorizar, validar } = require('../../middleware/seguridad');
const { SIN_ETIQUETAS, MENSAJE_SIN_ETIQUETAS } = require('../../dominio/textoSeguro');

const roles = z.enum(['ADMINISTRADOR', 'PRODUCCION', 'DISENO', 'VENDEDOR', 'OPERARIO']);
const areas = z.enum(['Ventas', 'Diseño', 'Bordado', 'Sublimación', 'Letreros', 'Grabado', 'Impresión gran formato', 'Administración']);

// Sin "contrasena": Administración no la fija (ni la conoce). La cuenta se crea con un enlace de
// primer acceso, igual que un restablecimiento (punto 7 de la revisión del equipo, 19-11-2026).
const esquemaNuevo = z.strictObject({
  nombre: z.string().trim().min(3).max(80).regex(SIN_ETIQUETAS, MENSAJE_SIN_ETIQUETAS),
  correo: z.email().max(120),
  rol: roles,
  area: areas.optional(),
});
const esquemaPerfil = z.strictObject({ rol: roles, area: areas.optional() });
// Fase A de la revisión de UX por perfil (Prompt 4, 05-12-2026): buscador y filtro por rol, área
// y estado en "Usuarios", para acotar la lista a medida que crece el personal.
const esquemaListadoUsuarios = z.strictObject({
  busqueda: z.string().trim().min(1).max(60).optional(),
  rol: roles.optional(),
  area: areas.optional(),
  // z.coerce.boolean() no sirve aquí: Boolean("false") da true (cualquier texto no vacío es
  // verdadero), así que "activo=false" filtraría igual que "activo=true".
  activo: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

function rutasUsuarios({ usuarios }) {
  const r = express.Router();
  r.use(autorizar('USUARIO_GESTIONAR'));

  r.get('/', validar(esquemaListadoUsuarios, 'query'), async (req, res) => {
    res.json(await usuarios.listar(req.datos.query));
  });

  r.post('/', validar(esquemaNuevo), async (req, res) => {
    res.status(201).json(await usuarios.crear(req.usuario, req.datos.body));
  });

  r.patch('/:id/perfil', validar(z.strictObject({ id: z.coerce.number().int().positive() }), 'params'), validar(esquemaPerfil),
    async (req, res) => {
      res.json(await usuarios.cambiarPerfil(req.usuario, req.datos.params.id, req.datos.body));
    });

  r.patch('/:id/estado', validar(z.strictObject({ id: z.coerce.number().int().positive() }), 'params'), validar(z.strictObject({ activo: z.boolean() })),
    async (req, res) => {
      res.json(await usuarios.cambiarEstado(req.usuario, req.datos.params.id, req.datos.body.activo));
    });

  r.post('/:id/restablecimiento', validar(z.strictObject({ id: z.coerce.number().int().positive() }), 'params'),
    async (req, res) => {
      res.status(201).json(await usuarios.generarEnlaceRestablecimiento(req.usuario, req.datos.params.id));
    });

  // Vía de recuperación si la persona perdió el acceso a su aplicación de autenticación (Funcionalidad 5)
  r.post('/:id/mfa/desactivar', validar(z.strictObject({ id: z.coerce.number().int().positive() }), 'params'),
    async (req, res) => {
      await usuarios.desactivarMfa(req.usuario, req.datos.params.id);
      return res.status(204).end();
    });

  return r;
}

// Tipos de evento de la bitácora que pueden estar ligados a un trabajo (ver entidad.tipo ===
// 'trabajo' en src/modulos/*; coincide con TEXTO_EVENTO en web/js/componentes.js). Fase A de la
// revisión de UX por perfil (Prompt 4, 05-12-2026): filtro por tipo en "/auditoria/recientes".
const tiposEventoTrabajo = z.enum([
  'TRABAJO_CREADO', 'DISENO_INICIADO', 'DISENO_ENVIADO', 'DISENO_APROBADO', 'DISENO_RECHAZADO',
  'ETAPA_INICIADA', 'ETAPA_COMPLETADA', 'ETAPA_LIBERADA', 'TRABAJO_DETENIDO', 'TRABAJO_REANUDADO',
  'MATERIAL_REGISTRADO',
]);
const esquemaRecientes = z.strictObject({
  pagina: z.coerce.number().int().min(1).max(500).default(1),
  limite: z.coerce.number().int().min(1).max(100).default(30),
  tipo: tiposEventoTrabajo.optional(),
  idUsuario: z.coerce.number().int().positive().optional(),
  fechaDesde: z.iso.date().optional(),
  fechaHasta: z.iso.date().optional(),
}).refine((d) => !d.fechaDesde || !d.fechaHasta || d.fechaDesde <= d.fechaHasta, { path: ['fechaHasta'], message: 'La fecha final debe ser igual o posterior a la inicial' });

function rutasAuditoria({ bitacora }) {
  const r = express.Router();
  // Montada antes que "/trabajos/:codigo" no hace falta aquí (son rutas distintas), pero si
  // alguna vez calzaran, esta debe ir primero para que "/recientes" no se intente leer como código.
  r.get('/recientes', autorizar('AUDITORIA_VER'),
    validar(esquemaRecientes, 'query'),
    async (req, res) => res.json(await bitacora.consultarRecientes(req.datos.query)));
  r.get('/trabajos/:codigo', autorizar('AUDITORIA_VER'),
    validar(z.strictObject({ codigo: z.string().regex(/^KT-\d{4}-\d{4}$/) }), 'params'),
    async (req, res) => res.json(await bitacora.consultarPorTrabajo(req.datos.params.codigo)));

  // Punto 5 de la revisión del equipo (19-11-2026): novedades para Vendedor y Diseño. Paginado
  // ("Cargar más") agregado en la segunda vuelta del punto 3 (20-11-2026).
  r.get('/novedades', autorizar('NOVEDADES_VER'),
    validar(z.strictObject({ pagina: z.coerce.number().int().min(1).max(500).default(1), limite: z.coerce.number().int().min(1).max(50).default(20) }), 'query'),
    async (req, res) => res.json(await bitacora.consultarNovedades(req.usuario, req.datos.query)));
  r.post('/novedades/vistas', autorizar('NOVEDADES_VER'), async (req, res) => {
    await bitacora.marcarNovedadesVistas(req.usuario);
    return res.status(204).end();
  });
  return r;
}

module.exports = { rutasUsuarios, rutasAuditoria };
