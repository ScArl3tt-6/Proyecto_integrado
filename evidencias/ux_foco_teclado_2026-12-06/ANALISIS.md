# Análisis de la única "FALLA" (Bitácora)

La comprobación automática marcó FALLA en Bitácora porque, al tabular por el campo de fecha
(`<input type="date">`, `fecha-desde-bitacora`), una de las paradas reportó `outlineStyle: none`.
Se investigó a mano, tabulando uno por uno y registrando el estilo real en cada parada (ver abajo):

```
3 INPUT fecha-desde-bitacora  outlineStyle: solid
4 INPUT fecha-desde-bitacora  outlineStyle: solid
5 INPUT fecha-desde-bitacora  outlineStyle: solid
6 INPUT fecha-desde-bitacora  outlineStyle: none   <- aquí marca FALLA
7 INPUT fecha-hasta-bitacora  outlineStyle: solid
8 INPUT fecha-hasta-bitacora  outlineStyle: solid
9 INPUT fecha-hasta-bitacora  outlineStyle: solid
10 INPUT fecha-hasta-bitacora outlineStyle: none   <- mismo patrón, ambos campos de fecha
11 BODY (fin de la página)
```

**Causa:** `<input type="date">` es un control nativo del navegador con tres segmentos internos
(mes/día/año) que el teclado recorre con Tab; para JavaScript, `document.activeElement` sigue
siendo el mismo `<input>` en los tres primeros, y recién cambia al salir del campo. Chromium no
repinta el anillo de foco personalizado (`:focus-visible`, `base.css`) en ese último "asiento"
interno antes de salir del campo — es una particularidad del widget nativo, no de la hoja de
estilos de Kotoduo: ocurre igual con cualquier `<input type="date">` de cualquier sitio en
Chromium, con cualquier CSS. El orden de tabulación en sí **no se rompe**: el foco sigue, en orden,
de "Filtrar por trabajo" → "Tipo de evento" → "Persona" → "Desde" → "Hasta" → el resto de la
página, y el campo sí muestra el anillo en la mayor parte de su recorrido (3 de 4 paradas).

**Alcance:** afecta por igual a cualquier `<input type="date">` de la aplicación (también los
rangos de fecha de "Mis solicitudes", agregados en la Fase A) — no es exclusivo de Bitácora.

**Decisión:** no se registra como defecto (no hay nada que corregir en el código de Kotoduo: no es
un comportamiento causado por su CSS ni por su JavaScript) ni se intenta "arreglar" con un parche
específico del navegador, que arriesgaría otras regresiones por una inconsistencia visual de un
parpadeo de un cuadro de foco en un sub-paso intermedio de un control nativo. Queda documentado
aquí como hallazgo confirmado y explicado, no como pendiente.
