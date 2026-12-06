# Hallazgos de UX por perfil — Fase 0 (05-12-2026)

Revisión visual contra `https://vpqia3l9di.execute-api.us-east-1.amazonaws.com`, con Playwright
(`scripts/ux-capturas-fase0.js`), capturas a 1280×720 y 390×844 (y 344×882 para Operario) en
`evidencias/ux_2026-12-05/antes/` (36 imágenes + `manifiesto.json`). Cada captura se miró a mano
contra los 6 criterios del Prompt 4 y, para cada pantalla, contra el código real en `web/js/` y
`src/`. No se inventó ningún requisito nuevo: lo que no corresponde a una HU/CP existente queda
marcado como "mejora de usabilidad".

Antes de esta revisión se limpiaron tres trabajos de prueba sueltos de una sesión anterior
(KT-2026-0007/0008/0009, "Verificacion E2E AWS...") que ensuciaban la Bandeja de diseño y el Panel
general en las primeras capturas — ver commit "Amplía limpiar-datos-qa.js...". Las capturas de
`antes/` ya están tomadas sobre datos limpios.

## Hallazgos confirmados o descartados por el equipo

| # | Reportado por el equipo | Confirmado/descartado | Evidencia |
|---|---|---|---|
| 1 | Ingreso: el aviso de modo demostración es grande y queda arriba de los botones; los botones de perfil son grandes y quedan desordenados | **Confirmado** | `01-ingreso-demo-1280.png`, `03-ingreso-demo-390.png`: el aviso ocupa 3 líneas en una caja de color antes de los botones; a 1280px quedan 2 por fila salvo "Operario Sublimación" (más ancho, desalinea la fila); a 390px esa misma fila queda sola (2+2+1+1) |
| 2 | Diseño: hay un paso de más (elegir la solicitud y volver a presionar para enviar la propuesta); el historial no tiene filtro ni orden | **Parcialmente confirmado** | El botón "Enviar propuesta" ya es directo en cada tarjeta "En diseño" (`diseno.js:107`, confirmado en `14-diseno-bandeja-1280.png`) — **no** hay paso de más ahí. El paso de más real es otro: "Tomar solicitud" solo recarga la bandeja (`diseno.js:142-143`), sin llevar al formulario; la persona debe volver a ubicar la tarjeta en "En diseño" y recién ahí presionar "Enviar propuesta". El historial ("Esperando aprobación"/"Rechazados"/"Aprobados") sí tiene filtro por sección y orden (chips + `selectorOrden`, ya construidos), pero **no tiene buscador por código/descripción ni contadores por sección** |
| 3 | Producción: registrar materiales queda al final de una página larga, con título y campos poco visibles | **Parcialmente confirmado** | `23-produccion-detalle-en-produccion.png`: "Materiales" no es literalmente lo último (hay "Historial" después), pero sí queda 4.º de 5 bloques, tras "Etapas" y "Versiones de diseño" — hay que pasar varias pantallas para llegar. El título ("Materiales", `<h2>`) y los campos tienen el mismo tamaño que el resto del sistema (no están reducidos); el problema es la **posición**, no el tamaño |
| 4 | Listas en general: faltan filtros y orden en los históricos; botones y textos chicos (ej. materiales) | **Confirmado parcialmente, con matices** | Bitácora (`30-admin-bitacora-1280.png`) y Usuarios (`29-admin-usuarios-1280.png`) no tienen ningún filtro ni buscador. "Mis solicitudes", "Aprobaciones" y "Bandeja de diseño" **ya tienen** filtro por estado, orden declarado en pantalla y (las dos primeras) paginación — ver tabla de abajo. Ningún texto ni botón del sistema midió bajo los umbrales de 44px/14px en las capturas revisadas (estilo único en `componentes.css`); no se encontró evidencia de "textos/botones chicos" como problema aparte de la posición de Materiales (ítem 3) |

## Qué ya existe (no se repite ni se re-inventa)

De sesiones de trabajo anteriores (ver comentarios "punto N de la revisión del equipo" en el
código), ya están construidos y en producción:

- Búsqueda por código/descripción server-side (ILIKE, parametrizada) en `GET /trabajos` y
  `GET /disenos/pendientes`.
- Orden server-side (`entrega_proxima`/`recientes`/`antiguos`) con la frase del criterio aplicado
  visible en pantalla (`selectorOrden`), en Mis solicitudes, Bandeja de diseño, Aprobaciones y Panel
  general.
- Paginación server-side (`pagina`/`limite`, validados con zod) en Mis solicitudes, Aprobaciones y
  Mis actividades.
- Filtro por estado (select o chips) en Mis solicitudes y Bandeja de diseño; agrupación por
  urgencia (tiles Atrasados/En curso/Detenidos/Terminados) en Panel general; filtro por área en
  Panel general.
- Contador de resultados en Aprobaciones ("1 propuesta pendiente de decisión").

## Tabla de hallazgos (para decidir Fase A/B/C)

| Perfil | Pantalla | Problema | Severidad | Solución propuesta | Esfuerzo |
|---|---|---|---|---|---|
| Todos | Ingreso (modo demo) | Aviso grande antes de los botones; botones desparejos (2 por fila, uno más ancho que el resto) y desordenados a 390px | Alta | Aviso corto en una línea/caja chica, debajo de los botones; grilla de 3 por fila (2 a 390px si no caben 3), botones del mismo ancho | Bajo |
| Diseño | Bandeja de diseño | "Tomar solicitud" no lleva al formulario de propuesta: hay que volver a ubicar la tarjeta | Alta | Al tomar la solicitud, ir directo a `#/disenos/:codigo/enviar` en vez de recargar la bandeja | Bajo |
| Diseño | Bandeja de diseño | Sin buscador ni contadores por sección (con pocos trabajos no estorba, pero crece sin tope) | Media | Buscador por código/descripción (reusa `busqueda` ya soportado por `GET /trabajos`); contador junto a cada chip de sección | Bajo |
| Producción | Detalle de trabajo | "Materiales" queda 4.º bloque de 5; tras aprobar, nada lo destaca | Alta | Mover "Materiales" justo después del resumen de etapa actual (antes de "Etapas"); al aprobar, resaltar y desplazar a esa sección en el detalle | Medio |
| Producción | Aprobaciones | No hay forma de ver decisiones ya tomadas (aprobadas/rechazadas), solo las pendientes | Alta | Nueva sección/pestaña "Decididas" con buscador, filtro por decisión y orden por fecha de decisión (`GET /disenos/decididos`, nuevo) | Medio |
| Vendedor | Mis solicitudes | Sin buscador ni filtro por rango de fecha de entrega (el resto ya existe) | Media | Buscador (reusa `busqueda` ya soportado); agregar `fechaDesde`/`fechaHasta` a `GET /trabajos` | Medio |
| Producción/Admin | Panel general | Sin buscador por código/descripción (área, estado y orden ya existen) | Media | Agregar `busqueda` server-side a `GET /panel` | Medio |
| Administración | Usuarios | Sin buscador ni filtro por rol/área/estado; con pocas cuentas no estorba, pero crece | Media | Agregar `busqueda`, `rol`, `area`, `activo` a `GET /usuarios` | Medio |
| Administración | Bitácora | Sin filtro por tipo de evento, persona ni rango de fechas (solo por trabajo); sin paginación — lista que solo crece | Alta | Agregar `tipo`, `idUsuario`, `desde`, `hasta`, `pagina`/`limite` a `GET /auditoria/recientes` | Medio |
| Operario | Mis actividades | Sin filtro de urgencia (la lista ya es solo lo accionable ahora, y ya viene ordenada por fecha de entrega) | Baja | Opcional: casilla "Solo atrasados" | Bajo |
| Todos | General | Foco de teclado, espaciados y estilo de tarjetas/filtros ya son consistentes (un solo sistema en `componentes.css`); no se encontraron elementos fuera de ese estilo en las capturas revisadas | — | Sin acción (Fase B revisa accesibilidad de foco igual, por si acaso) | — |

## Esfuerzo deferido explícitamente

- Paginación de la Bandeja de diseño: hoy trae hasta 50 trabajos en una sola consulta y los separa
  en 4 secciones en el navegador; paginar de verdad exigiría 4 consultas independientes (una por
  sección). Con los datos reales de Kotoduo (decenas de trabajos, no miles) el límite de 50 alcanza
  por ahora; queda anotado como límite conocido, no oculto.
- Paginación de Usuarios y de Panel general: listas de personal/trabajos activos, naturalmente
  acotadas (decenas, no miles); se prioriza el buscador/filtro sobre la paginación en el tiempo
  disponible.

## Plan de fases

- **Fase A (alta prioridad):** grilla de Ingreso; "Tomar solicitud" directo a enviar propuesta;
  buscador + contadores en Bandeja de diseño; Materiales arriba en el detalle + resaltado tras
  aprobar; historial de decididos en Aprobaciones; buscador+rango de fecha en Mis solicitudes;
  buscador en Panel general; buscador+filtros en Usuarios; filtros+paginación en Bitácora.
- **Fase B (media prioridad):** revisión de foco de teclado y consistencia visual general (ya buena
  en lo revisado); estados vacíos y confirmaciones (ya buenos en lo revisado, se confirma en
  verificación final); atajos entre pantallas relacionadas.
- **Fase C (baja prioridad):** casilla "Solo atrasados" en Mis actividades; pulido visual menor si
  queda tiempo.
