# Evidencia de respaldo y restauración (2026-12-02)

Registros de consola generados por el asistente Claude Code en el computador del equipo; no son capturas de pgAdmin ni de Compass.

| Archivo | Qué es |
|---|---|
| `respaldo.txt` | `npm run respaldo` (ejecución final, correcta) |
| `respaldo_probar.txt` | `npm run respaldo:probar` (ejecución final, correcta) |
| `respaldo_probar_intento1_fallido.txt` | Intento 1: falló por usar `pg_restore` 18 con un servidor 16 (`transaction_timeout`) |
| `respaldo_probar_intento2_fallido.txt` | Intento 2: la restauración de MongoDB perdió 5 propuestas (DEF-58) |

Los fallos no se borran: están registrados en `evidencias/defectos.md` (DEF-58). Las salidas no contienen contraseñas ni URI con usuario y clave (se buscaron todos los valores de `.env` y de las credenciales del administrador de MongoDB dentro de estos archivos; la única coincidencia fue el nombre de base `sst_kotoduo`, que no es un secreto).

## Valores medidos (ejecución final)

- Respaldo de PostgreSQL (`pg_dump -Fc`): 68 008 bytes.
- Respaldo de MongoDB (`mongodump --gzip --archive`, con los PDF de GridFS): 5 476 918 bytes.
- Tiempo del respaldo de las dos bases: 0,7 s.
- Restauración en bases temporales `sst_restauracion`: PostgreSQL 882 ms, MongoDB 500 ms, total 1 382 ms.
- Filas y documentos restaurados coinciden con la base real; 16 diseños: 11 con propuesta y archivo completo en GridFS y 5 propuestas anteriores a GridFS sin archivo registrado (limitación conocida, no pérdida).
- Las bases temporales se borraron: se comprobó después con una consulta a `pg_database` y a `listDatabases` (ninguna existe).

## Limitaciones

- Son datos de demostración, de poco volumen: los tiempos no se pueden extrapolar a datos reales de Kotoduo.
- La prueba se hizo con el servidor de la aplicación apagado o sin tráfico; no se midió un respaldo con carga.
