'use strict';
// HM-01 (Informe 3 / pruebas manuales, 21-11-2026): el servidor aceptaba etiquetas HTML en
// cualquier campo de texto libre (se guardó un "<script>alert(1)</script>" real en la descripción
// de KT-2026-0011). La app nunca usa innerHTML — todo texto se inserta con
// document.createTextNode (ver web/js/ui.js) — así que esto no se ejecuta en esta aplicación, pero
// el servidor debe rechazar la entrada en el borde, no confiar solo en cómo se pinta después (y
// nada garantiza que ese texto no termine en otro lugar: un PDF, un correo, otra integración).
// Único punto donde se define esta regla, para no repetirla distinta en cada esquema.
const SIN_ETIQUETAS = /^[^<>]*$/;
const MENSAJE_SIN_ETIQUETAS = 'No se permiten los caracteres "<" ni ">".';

module.exports = { SIN_ETIQUETAS, MENSAJE_SIN_ETIQUETAS };
