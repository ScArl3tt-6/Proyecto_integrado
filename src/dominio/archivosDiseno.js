'use strict';

// Validación de archivos de propuestas de diseño (lista blanca + firma real del archivo).
// SVG se excluye porque puede contener scripts embebidos (riesgo de XSS).
// Despliegue en AWS (04-12-2026): API Gateway HTTP rechaza cuerpos de más de 10 MB, así que en la
// nube este tamaño baja de 15 a 9 MB (entorno.archivoMaxMb, variable SST_ARCHIVO_MAX_MB). El valor
// se inyecta desde fuera (igual que entorno.claveMfa en src/dominio/cifradoMfa.js) en vez de leerse
// aquí directo de process.env, para que este módulo siga sin depender del entorno de ejecución.
const TAMANO_MAXIMO_POR_DEFECTO = 15 * 1024 * 1024; // 15 MB
const FIRMAS = new Map(Object.entries({
  'application/pdf': { extension: ['pdf'], firma: [0x25, 0x50, 0x44, 0x46] },
  'image/png': { extension: ['png'], firma: [0x89, 0x50, 0x4e, 0x47] },
  'image/jpeg': { extension: ['jpg', 'jpeg'], firma: [0xff, 0xd8, 0xff] },
}));

function crearValidadorArchivoDiseno(tamanoMaximoBytes = TAMANO_MAXIMO_POR_DEFECTO) {
  return function validarArchivoDiseno({ nombre, tipoMime, tamanoBytes, cabeceraBase64 }) {
    const errores = [];
    const regla = FIRMAS.get(tipoMime);
    if (!regla) return { valido: false, errores: ['Tipo de archivo no permitido'] };

    // Lista negra en vez de blanca: un nombre de archivo real puede traer casi cualquier símbolo
    // ("#foto #1.jpg", "diseño (v2).pdf", "logo & boceto.png"); lo único que de verdad hace falta
    // rechazar son los caracteres de control, las barras (no es una ruta real) y "..". DEF-11:
    // la lista blanca anterior rechazaba nombres reales comunes con un error poco claro.
    if (nombre.length < 1 || nombre.length > 100 || /[\u0000-\u001f\u007f/\\]/.test(nombre) || nombre.includes('..')) errores.push('Nombre de archivo inválido');
    const extension = nombre.split('.').pop().toLowerCase();
    if (!regla.extension.includes(extension)) errores.push('La extensión no coincide con el tipo declarado');
    if (!Number.isInteger(tamanoBytes) || tamanoBytes <= 0 || tamanoBytes > tamanoMaximoBytes) errores.push('Tamaño fuera de rango');

    const cabecera = Buffer.from(cabeceraBase64 || '', 'base64');
    const coincide = cabecera.length >= regla.firma.length && regla.firma.every((byte, i) => cabecera.readUInt8(i) === byte);
    if (!coincide) errores.push('El contenido no corresponde al tipo declarado');

    return { valido: errores.length === 0, errores };
  };
}

module.exports = { crearValidadorArchivoDiseno, TAMANO_MAXIMO_POR_DEFECTO };
