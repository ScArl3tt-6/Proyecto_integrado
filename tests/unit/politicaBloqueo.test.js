'use strict';
const { calcularEsperaMinutos } = require('../../src/dominio/politicaBloqueo');

describe('calcularEsperaMinutos (DEF-59, espera progresiva)', () => {
  test.each([
    [0, 0], [1, 0], [2, 0],
    [3, 1], [4, 5], [5, 15], [6, 60], [7, 360], [8, 1440],
    [9, 1440], [20, 1440], // tope: de ahí en adelante siempre 24 horas
  ])('con %i intentos fallidos, la espera es %i minuto(s)', (intentos, minutos) => {
    expect(calcularEsperaMinutos(intentos)).toBe(minutos);
  });
});
