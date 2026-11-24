'use strict';
const crypto = require('node:crypto');

// Hallazgo del Informe 3 / pruebas manuales (21-11-2026): el secreto TOTP (usuario.mfa_secreto) se
// guardaba en claro. Quien tuviera una copia de la base (respaldo, fuga, acceso directo a
// PostgreSQL) podría generar códigos válidos para cualquier cuenta con MFA activo, sin necesitar
// su contraseña — el mismo argumento por el que la contraseña se guarda con argon2, no en claro.
// Se cifra en reposo con AES-256-GCM (autenticado: un dato alterado falla al descifrar, no se
// descifra mal en silencio) y una clave que vive FUERA de la base, en SST_MFA_CLAVE (variable de
// entorno, igual que SST_JWT_SECRETO — nunca en .env.example ni en el repositorio). La clave se
// recibe como parámetro (no se lee "process.env" aquí dentro) para seguir el mismo patrón que
// "entorno.secretoJwt": un solo lugar (src/config/entorno.js) decide de dónde sale cada secreto.
function crearCifradoMfa(claveBase64) {
  const clave = Buffer.from(claveBase64, 'base64');
  if (clave.length !== 32) throw new Error('SST_MFA_CLAVE debe decodificar a 32 bytes en base64 (AES-256).');

  // null pasa derecho (una cuenta sin MFA en curso tiene mfa_secreto = NULL).
  function cifrarSecretoMfa(textoPlano) {
    if (textoPlano === null || textoPlano === undefined) return null;
    const iv = crypto.randomBytes(12);
    const cifrador = crypto.createCipheriv('aes-256-gcm', clave, iv);
    const cifrado = Buffer.concat([cifrador.update(textoPlano, 'utf8'), cifrador.final()]);
    const etiqueta = cifrador.getAuthTag();
    return Buffer.concat([iv, etiqueta, cifrado]).toString('base64');
  }

  function descifrarSecretoMfa(textoCifrado) {
    if (textoCifrado === null || textoCifrado === undefined) return null;
    const datos = Buffer.from(textoCifrado, 'base64');
    const iv = datos.subarray(0, 12);
    const etiqueta = datos.subarray(12, 28);
    const cifrado = datos.subarray(28);
    const descifrador = crypto.createDecipheriv('aes-256-gcm', clave, iv);
    descifrador.setAuthTag(etiqueta);
    return Buffer.concat([descifrador.update(cifrado), descifrador.final()]).toString('utf8');
  }

  return { cifrarSecretoMfa, descifrarSecretoMfa };
}

module.exports = { crearCifradoMfa };
