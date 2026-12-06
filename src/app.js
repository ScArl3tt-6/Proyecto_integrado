'use strict';
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
const { z } = require('zod');
const { autenticar, autorizar, verificarCsrf, validar, manejarErrores } = require('./middleware/seguridad');
const { crearServicioBitacora } = require('./modulos/auditoria/servicioBitacora');
const { crearServicioAutenticacion } = require('./modulos/auth/servicioAutenticacion');
const { crearServicioTrabajos } = require('./modulos/trabajos/servicioTrabajos');
const { crearServicioDisenos } = require('./modulos/disenos/servicioDisenos');
const { crearServicioPanel } = require('./modulos/panel/servicioPanel');
const { crearServicioUsuarios } = require('./modulos/usuarios/servicioUsuarios');
const { crearServicioCatalogos } = require('./modulos/catalogos/servicioCatalogos');
const { rutasAutenticacion } = require('./modulos/auth/rutasAutenticacion');
const { rutasTrabajos } = require('./modulos/trabajos/rutasTrabajos');
const { rutasDisenos } = require('./modulos/disenos/rutasDisenos');
const { rutasUsuarios, rutasAuditoria } = require('./modulos/usuarios/rutasUsuarios');
const { rutasCatalogos } = require('./modulos/catalogos/rutasCatalogos');
const { rutasDemo } = require('./modulos/demo/rutasDemo');
const { VERSION } = require('./version');

function crearApp({ entorno, pg, mongoDb, registro = console }) {
  const bitacora = crearServicioBitacora(mongoDb, pg);
  const autenticacion = crearServicioAutenticacion({ pg, entorno, bitacora });
  const servicios = {
    bitacora,
    autenticacion,
    trabajos: crearServicioTrabajos({ pg, bitacora }),
    disenos: crearServicioDisenos({ pg, mongoDb, bitacora, entorno }),
    panel: crearServicioPanel({ pg }),
    usuarios: crearServicioUsuarios({ pg, bitacora, autenticacion, entorno }),
    catalogos: crearServicioCatalogos({ pg, entorno }),
  };

  const app = express();
  app.disable('x-powered-by');
  // Despliegue en AWS (prompt 2, 04-12-2026): configurable (SST_TRUST_PROXY), apagado por defecto.
  // Se enciende solo cuando de verdad hay un proxy delante (Nginx, y detrás de este, API
  // Gateway), para que req.ip refleje la IP real del cliente y el límite de intentos y las
  // cookies "Secure" funcionen como corresponde; en desarrollo local (sin proxy) queda apagado.
  app.set('trust proxy', entorno.confiarProxy ? 1 : false);
  app.use(helmet({
    // imgSrc admite "data:" para el código QR del segundo factor (Funcionalidad 5), que se genera
    // en el servidor como una imagen incrustada, sin subirla a ningún lado
    // upgradeInsecureRequests (directiva por defecto de Helmet) reescribe toda solicitud propia de
    // "http:" a "https:", incluidos CSS/JS cargados por router.js: mientras el sitio se sirva por
    // HTTP puro (desarrollo local y, hoy, el servidor de AWS sin API Gateway/HTTPS delante), eso
    // deja al navegador pidiendo recursos a un puerto 443 que no existe y la página nunca termina
    // de cargar. Se desactiva aquí; se puede quitar esta línea el día que haya HTTPS de verdad.
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], imgSrc: ["'self'", 'data:'], objectSrc: ["'none'"], frameAncestors: ["'none'"], upgradeInsecureRequests: null } },
    strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true },
  }));
  // Las respuestas de la API contienen datos de sesión y de trabajos: no deben quedar en cachés del navegador ni de intermediarios
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  // Punto A de la revisión del equipo (19-11-2026): si el servidor que de verdad está respondiendo
  // quedó desactualizado respecto al código con el que se armó la pantalla (por ejemplo, alguien lo
  // dejó corriendo antes de un cambio), el navegador lo nota solo y avisa en vez de fallar en
  // silencio o confundir a quien prueba. Ver web/js/api.js (detección) y web/js/router.js (aviso).
  app.use('/api', (req, res, next) => { res.set('X-SST-Version', VERSION); next(); });
  // Límite general por IP y minuto, contra abuso y denegación de servicio (el inicio de sesión tiene límites propios)
  app.use('/api', rateLimit({
    windowMs: 60 * 1000, limit: entorno.limiteGeneral, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: 'Demasiadas solicitudes, intente nuevamente en un minuto' },
  }));
  app.use(cookieParser());

  const sesion = autenticar({ entorno, pg, bitacora });
  // Diseños sube archivos reales en base64 (hasta entorno.archivoMaxMb cada uno, 15 MB por
  // defecto, 9 MB en AWS por el límite de API Gateway: ver src/dominio/archivosDiseno.js): necesita
  // un límite de cuerpo mayor que el resto de la API. Se monta ANTES del express.json() genérico de
  // abajo para que ese límite más chico no intercepte primero la solicitud (Express ya no vuelve
  // a parsear un cuerpo que otro express.json() anterior marcó como leído).
  app.use('/api/disenos', sesion, verificarCsrf, express.json({ limit: '65mb' }), rutasDisenos({ ...servicios, entorno }));
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/auth', rutasAutenticacion({ autenticacion, entorno, autenticar: sesion, verificarCsrf, usuarios: servicios.usuarios }));
  app.use('/api/trabajos', sesion, verificarCsrf, rutasTrabajos(servicios));
  app.use('/api/usuarios', sesion, verificarCsrf, rutasUsuarios(servicios));
  app.use('/api/auditoria', sesion, verificarCsrf, rutasAuditoria(servicios));
  app.use('/api/catalogos', sesion, rutasCatalogos(servicios));
  // Sin "sesion" a propósito: se usa antes de ingresar, desde la propia pantalla de ingreso.
  app.use('/api/demo', rutasDemo({ pg, entorno }));
  // "busqueda" (Fase A de la revisión de UX, Prompt 4, 05-12-2026): acota el panel por código o
  // descripción, igual que ya existe en otras listas.
  const esquemaPanel = z.strictObject({ busqueda: z.string().trim().min(1).max(60).optional() });
  app.get('/api/panel', sesion, autorizar('PANEL_VER'), validar(esquemaPanel, 'query'),
    async (req, res) => res.json(await servicios.panel.resumen(new Date(), req.datos.query)));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Recurso no encontrado' }));

  // El estático se monta después de las rutas de /api: una petición a /api que no calzó arriba
  // ya respondió y nunca llega aquí, así que el archivo de respaldo jamás compite con la API.
  app.use(express.static(path.join(__dirname, '..', 'web')));
  app.use((req, res) => res.status(404).type('text/plain').send('Página no encontrada'));

  app.use(manejarErrores(registro));
  return { app, servicios };
}

module.exports = { crearApp };
