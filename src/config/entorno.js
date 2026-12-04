'use strict';
const path = require('node:path');

// Los secretos se leen solo desde variables de entorno; nunca se escriben en el código.
function requerida(nombre) {
  // nombre es una constante del código, no una entrada del usuario
  // eslint-disable-next-line security/detect-object-injection
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre}`);
  return valor;
}

function cargarEntorno() {
  const secretoJwt = requerida('SST_JWT_SECRETO');
  if (secretoJwt.length < 32) throw new Error('SST_JWT_SECRETO debe tener al menos 32 caracteres');
  const puerto = Number(process.env.SST_PUERTO || 3000);
  return Object.freeze({
    puerto,
    produccion: process.env.NODE_ENV === 'production',
    secretoJwt,
    // HM (Informe 3, 21-11-2026): clave para cifrar/descifrar el secreto TOTP en reposo (ver
    // src/dominio/cifradoMfa.js), fuera de la base, igual que secretoJwt.
    claveMfa: requerida('SST_MFA_CLAVE'),
    // Para enlaces que se entregan a otra persona (primer acceso, restablecimiento): dónde vive de
    // verdad la aplicación para quien lo recibe, no de dónde Administración mira la pantalla al
    // generarlo (localhost en desarrollo nunca sirve para nadie más). Punto 7 de la revisión del
    // equipo, 19-11-2026.
    urlBase: (process.env.SST_URL_BASE || `http://localhost:${puerto}`).replace(/\/+$/, ''),
    mongoUri: requerida('SST_MONGO_URI'),
    mongoBase: process.env.SST_MONGO_BASE || 'sst_kotoduo',
    pgUrl: requerida('SST_PG_URL'),
    minutosAcceso: 15,
    horasSesion: 8,
    minutosInactividad: 30, // sin ninguna solicitud autenticada real en este tiempo, la sesión se cierra sola
    minutosRestablecimiento: 30, // vigencia del enlace de restablecimiento de contraseña generado por Administración
    minutosDesafioMfa: 5, // tiempo para escribir el código de verificación en dos pasos tras la contraseña correcta
    limiteGeneral: Number(process.env.SST_LIMITE_GENERAL || 600), // solicitudes por minuto y por IP
    intentosMaximos: 5,
    minutosBloqueo: 15,
    // Login de demostración (prompt AWS, 04-12-2026): apagado por defecto a propósito, para que una
    // instalación real nunca lo tenga encendido sin darse cuenta. Ver src/modulos/demo/rutasDemo.js.
    modoDemo: process.env.SST_MODO_DEMO === '1',
    archivoCredencialesDemo: process.env.SST_ARCHIVO_CREDENCIALES_DEMO || path.join(__dirname, '..', '..', '.demo-credenciales.txt'),
    // Despliegue en AWS (04-12-2026): API Gateway HTTP rechaza cuerpos de más de 10 MB; en la nube
    // esta variable se fija en 9. Local y en el demo de un solo servidor, 15 (el de siempre).
    archivoMaxMb: Number(process.env.SST_ARCHIVO_MAX_MB || 15),
    // Despliegue en AWS (prompt 2, 04-12-2026): apagado por defecto a propósito. Solo se activa
    // cuando de verdad hay un proxy delante (Nginx, y detrás de este, API Gateway) que agrega
    // X-Forwarded-For; si no, "confiar" en esa cabecera permitiría falsear la IP y saltarse los
    // límites de intentos. Ver src/app.js.
    confiarProxy: process.env.SST_TRUST_PROXY === '1',
    // TLS hacia RDS (sslmode=verify-full): sin SST_PG_SSL=1, todo sigue como siempre (sin TLS,
    // como en desarrollo local). Con SST_PG_SSL=1, SST_PG_CA debe apuntar al paquete de la entidad
    // certificadora de RDS (global-bundle.pem) para verificar el certificado por completo.
    pgSsl: process.env.SST_PG_SSL === '1',
    pgCa: process.env.SST_PG_CA || null,
  });
}

module.exports = { cargarEntorno };
