-- SST Kotoduo — consultas de presentación (base PostgreSQL real, RDS)
--
-- Pensadas para ejecutarse una por una durante la demostración en vivo (ES3), con \i desde psql,
-- contra los datos reales de demostración ya sembrados en RDS. Son todas de solo lectura (ningún
-- INSERT/UPDATE/DELETE): no cambian nada en la base real. Cada bloque tiene un comentario que
-- explica qué muestra y por qué le interesa a quien evalúa.

-- 1. Catálogo de tablas reales del esquema (visión general: cuántas tablas, normalización por
--    catálogos separados en vez de texto libre repetido — rol, área, tipo_trabajo, material).
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;

-- 2. Roles y áreas: catálogos normalizados (3FN) en vez de guardar el texto del rol/área repetido
--    en cada usuario o trabajo.
SELECT id_rol, nombre FROM rol ORDER BY id_rol;
SELECT id_area, nombre, tipo FROM area ORDER BY id_area;

-- 3. Un trabajo real, con el join completo: tipo, vendedor, etapas (con su plantilla y área) y
--    diseño/aprobación si ya los tiene. Demuestra las relaciones entre las siete tablas centrales.
SELECT
  t.codigo, t.descripcion, t.cantidad, t.fecha_compromiso, t.estado,
  tt.nombre AS tipo_trabajo,
  u.nombre AS vendedor
FROM trabajo t
JOIN tipo_trabajo tt ON tt.id_tipo = t.id_tipo
JOIN usuario u ON u.id_usuario = t.id_vendedor
ORDER BY t.creado_en DESC
LIMIT 5;

-- 4. Etapas de un trabajo real que ya tiene al menos una etapa en curso o completada (se elige
--    solo: no hace falta pegar a mano un código de la demostración), con el nombre real de la
--    etapa, el área responsable y quién la tiene tomada.
SELECT
  t.codigo, et.orden, ep.nombre AS etapa, a.nombre AS area, et.estado,
  resp.nombre AS responsable, et.inicio, et.termino
FROM etapa_trabajo et
JOIN trabajo t ON t.id_trabajo = et.id_trabajo
JOIN etapa_plantilla ep ON ep.id_etapa_plantilla = et.id_etapa_plantilla
JOIN area a ON a.id_area = ep.id_area
LEFT JOIN usuario resp ON resp.id_usuario = et.id_responsable
WHERE t.id_trabajo = (
  SELECT id_trabajo FROM etapa_trabajo WHERE estado <> 'PENDIENTE' ORDER BY id_trabajo LIMIT 1
)
ORDER BY et.orden;

-- 5. Flujo configurable por tipo de trabajo (CP-02): qué etapas y en qué orden le corresponden a
--    cada tipo, sin estar escrito a fuego en el código de la aplicación.
SELECT tt.nombre AS tipo_trabajo, ep.orden, ep.nombre AS etapa, a.nombre AS area
FROM etapa_plantilla ep
JOIN tipo_trabajo tt ON tt.id_tipo = ep.id_tipo
JOIN area a ON a.id_area = ep.id_area
ORDER BY tt.nombre, ep.orden;

-- 6. Trabajos agrupados por estado (lo mismo que agrupa el Panel general en pantalla), para
--    mostrar que la misma consulta de fondo sostiene lo que ve Administración/Producción.
SELECT estado, COUNT(*) AS cantidad
FROM trabajo
GROUP BY estado
ORDER BY COUNT(*) DESC;

-- 7. Trabajos atrasados: en producción, con fecha comprometida ya vencida (la misma regla de
--    negocio que usa la aplicación — src/dominio/flujoTrabajo.js — expresada en SQL).
SELECT codigo, descripcion, fecha_compromiso, estado
FROM trabajo
WHERE estado = 'EN_PRODUCCION' AND fecha_compromiso < CURRENT_DATE
ORDER BY fecha_compromiso;

-- 8. Materiales registrados en un trabajo (RF-08), con cantidad y medida.
SELECT t.codigo, m.nombre AS material, tm.cantidad, m.unidad, tm.medida
FROM trabajo_material tm
JOIN trabajo t ON t.id_trabajo = tm.id_trabajo
JOIN material m ON m.id_material = tm.id_material
ORDER BY t.codigo;

-- 9. Diseños y su decisión (aprobado/rechazado/pendiente), con quién decidió y cuándo.
SELECT
  t.codigo, d.version, dis.nombre AS disenador, d.estado AS estado_diseno,
  ap.decision, aprob.nombre AS aprobador, ap.decidido_en
FROM diseno d
JOIN trabajo t ON t.id_trabajo = d.id_trabajo
JOIN usuario dis ON dis.id_usuario = d.id_disenador
LEFT JOIN aprobacion_diseno ap ON ap.id_diseno = d.id_diseno
LEFT JOIN usuario aprob ON aprob.id_usuario = ap.id_aprobador
ORDER BY t.codigo, d.version;

-- 10. Personal real por rol y área (sin el hash de la contraseña: nunca se expone esa columna).
SELECT u.nombre, r.nombre AS rol, a.nombre AS area, u.activo, u.mfa_habilitado
FROM usuario u
JOIN rol r ON r.id_rol = u.id_rol
LEFT JOIN area a ON a.id_area = u.id_area
ORDER BY r.nombre, u.nombre;

-- 11. Índices reales creados para las consultas más frecuentes (optimización, no solo el índice
--     automático de cada clave primaria/foránea).
SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public' AND indexname LIKE 'idx_%'
ORDER BY indexname;

-- 12. Integridad referencial: todas las claves foráneas declaradas entre las tablas (demuestra que
--     las relaciones del modelo están en la base, no solo "a mano" en el código de la aplicación).
--     Se usa el catálogo real (pg_constraint) y no information_schema.constraint_column_usage:
--     probado contra la base real, esa vista de information_schema solo muestra las columnas
--     referenciadas de las tablas que el rol conectado posee (no basta con que pueda leerlas), así
--     que con sst_app devuelve 0 filas aunque las 18 claves foráneas sí existen; pg_constraint no
--     tiene ese filtro y muestra las 18 completas.
SELECT
  rel.relname AS tabla, att.attname AS columna,
  frel.relname AS tabla_referenciada, fatt.attname AS columna_referenciada
FROM pg_constraint con
JOIN pg_class rel ON rel.oid = con.conrelid
JOIN pg_class frel ON frel.oid = con.confrelid
JOIN unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
JOIN unnest(con.confkey) WITH ORDINALITY AS fk(attnum, ord) ON fk.ord = k.ord
JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = k.attnum
JOIN pg_attribute fatt ON fatt.attrelid = con.confrelid AND fatt.attnum = fk.attnum
WHERE con.contype = 'f' AND rel.relnamespace = 'public'::regnamespace
ORDER BY tabla, columna;
