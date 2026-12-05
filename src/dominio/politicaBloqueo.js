'use strict';

// Espera progresiva por intentos fallidos (DEF-59): sustituye el bloqueo fijo de 5 intentos/15
// minutos. El contador de intentos (usuario.intentos_fallidos) nunca se reinicia solo porque una
// espera terminó: solo con un ingreso correcto o una contraseña nueva (ver servicioAutenticacion.js).
// Único lugar del código donde vive esta escala, para poder ajustarla sin buscar en otros archivos.
const TABLA_ESPERA_MINUTOS = [
  { desde: 3, minutos: 1 },
  { desde: 4, minutos: 5 },
  { desde: 5, minutos: 15 },
  { desde: 6, minutos: 60 },
  { desde: 7, minutos: 360 },
  { desde: 8, minutos: 1440 }, // tope: de aquí en adelante siempre 24 horas
];

function calcularEsperaMinutos(intentosFallidos) {
  let minutos = 0;
  for (const regla of TABLA_ESPERA_MINUTOS) {
    if (intentosFallidos >= regla.desde) minutos = regla.minutos;
  }
  return minutos;
}

module.exports = { calcularEsperaMinutos, TABLA_ESPERA_MINUTOS };
