'use strict';
const express = require('express');
const fs = require('node:fs');

// Una línea de .demo-credenciales.txt (ver scripts/sembrar-demo.js) luce así:
//   ADMINISTRADOR  koto@kotoduo.test        palabra1 palabra2 palabra3 palabra4
const PATRON_LINEA = /^([A-ZÑ]+)\s+(\S+@\S+)\s+(.+)$/;

const TEXTO_POR_ROL = { ADMINISTRADOR: 'Administración', PRODUCCION: 'Producción', DISENO: 'Diseño', VENDEDOR: 'Vendedor' };

function etiquetaCuenta(rol, area) {
  if (rol === 'OPERARIO') return area === 'Sublimación' ? 'Operario Sublimación' : 'Operario';
  // rol viene del archivo de credenciales de demostración (configuración del servidor), no de una solicitud
  // eslint-disable-next-line security/detect-object-injection
  return TEXTO_POR_ROL[rol] || rol;
}

function leerCuentasDelArchivo(ruta) {
  // ruta viene de entorno.archivoCredencialesDemo (configuración del servidor), nunca de una solicitud
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  const contenido = fs.readFileSync(ruta, 'utf8');
  const cuentas = [];
  for (const linea of contenido.split('\n')) {
    const m = PATRON_LINEA.exec(linea.trim());
    if (m) cuentas.push({ rol: m[1], correo: m[2], contrasena: m[3].trim() });
  }
  return cuentas;
}

// Login de demostración (prompt AWS, 04-12-2026): fila de botones por rol bajo el formulario de
// ingreso (ver web/js/pantallas/ingreso.js), controlada por SST_MODO_DEMO. Apagada (por defecto),
// esta ruta no existe (404): ni una persona que conozca la URL puede distinguir si el modo
// demostración está instalado o no. Encendida, lee las cuentas desde el archivo que ya genera
// "npm run demo:sembrar" en el propio servidor (nunca desde el repositorio, que ni lo tiene) y
// excluye cualquier cuenta con la verificación en dos pasos activada: el botón solo rellena correo
// y contraseña, no sabe responder un código de un solo uso.
function rutasDemo({ pg, entorno }) {
  const router = express.Router();

  router.get('/cuentas', async (req, res, next) => {
    if (!entorno.modoDemo) return res.status(404).json({ error: 'Recurso no encontrado' });
    try {
      let cuentasArchivo;
      try {
        cuentasArchivo = leerCuentasDelArchivo(entorno.archivoCredencialesDemo);
      } catch {
        return res.status(503).json({ error: 'No hay cuentas de demostración. Ejecuta "npm run demo:sembrar" en el servidor.' });
      }
      if (!cuentasArchivo.length) {
        return res.status(503).json({ error: 'No hay cuentas de demostración. Ejecuta "npm run demo:sembrar" en el servidor.' });
      }

      const correos = cuentasArchivo.map((c) => c.correo);
      const { rows } = await pg.query(
        `SELECT u.correo, u.mfa_habilitado, a.nombre AS area
           FROM usuario u
           LEFT JOIN area a ON a.id_area = u.id_area
          WHERE u.correo = ANY($1)`,
        [correos],
      );
      const porCorreo = new Map(rows.map((r) => [r.correo, r]));

      const cuentas = cuentasArchivo
        .filter((c) => {
          const u = porCorreo.get(c.correo);
          return u && !u.mfa_habilitado;
        })
        .map((c) => ({ etiqueta: etiquetaCuenta(c.rol, porCorreo.get(c.correo).area), correo: c.correo, contrasena: c.contrasena }));

      res.json(cuentas);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { rutasDemo };
