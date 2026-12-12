INACAP · Sede Temuco · Ingeniería en Ciberseguridad

**Proyecto Integrado · Evaluación 4**

**Plan de mantención del Sistema de Seguimiento y Trazabilidad de Trabajos Productivos (SST Kotoduo)**

**Integrantes:** Catalina Quezada, Génesis Quezada y Malia Cabrera · **Docente:** Manuel Sánchez Cárcamo · **Sección:** IEC-N4-C2

# 1. Objetivo y alcance

El plan define qué hacemos, quién lo hace, cada cuánto y con qué herramientas para que el SST Kotoduo siga **funcionando, seguro y recuperable** después de la entrega. Es el plan que el equipo adopta desde la entrega; se divide en tareas con responsable, frecuencia y registro, para poder comprobar que se cumple.

**Qué cubre:** la aplicación (Node.js y Express), la base PostgreSQL, la base MongoDB con sus archivos (GridFS), la configuración y las claves (.env), la integración continua en GitHub, las pruebas y la documentación. **Qué no cubre:** los computadores de Kotoduo, la red de la empresa y la integración con el ERP, que están fuera del alcance acordado.

**Cómo leer el estado.** En las tablas, «Existe» es algo que ya está en el proyecto y se usa hoy. «Parcial» existe en parte. «Se implementa» es lo que este plan agrega y todavía no está funcionando; no se presenta como hecho.

# 2. Qué hay que mantener

Tabla 1. Inventario de lo que se mantiene.

| **Componente**                    | **Versión**                                             | **Dónde está**                                                                 | **Qué pasa si falla**                                                                                 |
|-----------------------------------|---------------------------------------------------------|--------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------|
| Aplicación (servidor y pantallas) | Node.js 24.16 · Express 5 · JavaScript                  | Carpeta del proyecto y repositorio de GitHub                                   | Nadie puede usar el sistema                                                                           |
| Base estructurada                 | PostgreSQL 16.14 · puerto 5432                          | Servicio de Windows postgresql-x64-16 (inicio automático)                      | Se pierden trabajos, etapas, usuarios y aprobaciones                                                  |
| Base documental y archivos        | MongoDB 8.3.2 · puerto 27027 con autenticación          | Proceso que arranca con npm run mongo:iniciar; datos en la carpeta datos/mongo | Se pierden la Bitácora, las propuestas y los PDF de diseño                                            |
| Configuración y claves            | Archivo .env (no se sube a GitHub)                      | Computador del equipo                                                          | Sin las claves la aplicación no se conecta; sin SST_MFA_CLAVE nadie con segundo factor puede ingresar |
| Integración continua              | GitHub Actions · Node 24 · postgres:16 y mongo:8        | GitHub                                                                         | Cambios sin revisar automática                                                                        |
| Documentación                     | Informes 1 a 3, manual de usuario, registro de defectos | Repositorio (docs y evidencias)                                                | El equipo y Kotoduo no pueden operar ni corregir con seguridad                                        |

# 3. Tipos de mantención

Tabla 2. Tipos de mantención aplicados al SST.

| **Tipo**               | **Para qué**                                   | **Ejemplos en este proyecto**                                                                                                                                                                                 |
|------------------------|------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Correctiva             | Arreglar lo que falla                          | DEF-50 a DEF-57: se rechazó el texto con etiquetas, se corrigió el cierre de sesión al desactivar el segundo factor y el desplazamiento en celular. Se corrigieron y verificaron entre el 21 y el 24-11-2026. |
| Preventiva             | Evitar que falle                               | Respaldos y prueba de restauración, npm run verificar, npm audit, pruebas automáticas en cada cambio.                                                                                                         |
| De seguridad           | Mantener las defensas al día                   | Actualizar dependencias, rotar claves, revisar cuentas, buscar secretos con gitleaks.                                                                                                                         |
| Adaptativa y evolutiva | Seguir el cambio del entorno y de la necesidad | Actualizar Node.js, PostgreSQL y MongoDB; pasar a la nube; avisos por correo; asignación explícita de etapas.                                                                                                 |

# 4. Roles y reparto

Las tres integrantes se reparten las tareas por **área**, con la misma cantidad (seis tareas cada una), y además rotan cada semana como **responsable de turno**: esa persona hace la revisión semanal y avisa si algo falla. Ningún cambio se fusiona en la rama principal sin la revisión de otra integrante.

Tabla 3. Roles de mantención.

| **Integrante**   | **Área**               | **Responsabilidades principales**                                                                                                                          |
|------------------|------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Catalina Quezada | Datos y respaldos      | Respaldo diario de las dos bases, prueba de restauración, espacio en disco, revisión de la Bitácora, archivo de la Bitácora antigua y medición de índices. |
| Génesis Quezada  | Seguridad y plataforma | Integración continua y dependencias, actualización de Node.js y de las bases, rotación de claves, arranque y servicios, y alertas de seguridad.            |
| Malia Cabrera    | Calidad y soporte      | Pruebas de regresión, manual de usuario, cuentas de usuario, registro y seguimiento de defectos y prueba de carga.                                         |

Cada integrante debe poder hacer las tareas de las otras: por eso el simulacro de recuperación (tarea 18) lo hacen las tres, cada una en un tramo distinto.

# 5. Calendario de tareas

Tabla 4. Tareas de mantención programadas.

| **N.º** | **Tarea**                                                                                                                  | **Frecuencia**          | **Herramienta**                               | **Responsable** | **Registro**                                | **Estado hoy** |
|---------|----------------------------------------------------------------------------------------------------------------------------|-------------------------|-----------------------------------------------|-----------------|---------------------------------------------|----------------|
| 1       | Respaldo completo de PostgreSQL y de MongoDB (con archivos); MongoDB además cada hora (Tarea 2, 11-12-2026, meta de 1 hora de pérdida máxima) | Diaria (MongoDB: cada hora) | pg_dump y mongodump, programados en Windows; en AWS: `respaldo-diario.timer` + `respaldo-mongo-horario.timer` | Catalina        | Archivo con fecha y registro de resultado   | Existe (local y en AWS). En el servidor de AWS: timers de systemd instalados y habilitados (`infra/aws/respaldo-diario.timer`, `infra/aws/respaldo-mongo-horario.timer`, suben a S3 con retención por capas, `infra/aws/respaldo-s3-lifecycle.json`). |
| 2       | Comprobar que PostgreSQL y MongoDB están activos y que la aplicación responde; correr npm run verificar tras cada reinicio | Diaria y tras reinicios | npm run verificar                             | Turno           | Resultado 13 de 13                          | Existe         |
| 3       | Revisar la Bitácora y las cuentas con intentos fallidos o bloqueadas                                                       | Semanal                 | Pantalla Bitácora                             | Catalina        | Nota en el registro de mantención           | Existe         |
| 4       | Revisar espacio en disco y tamaño de las bases                                                                             | Semanal                 | Explorador de Windows; pgAdmin y Compass      | Catalina        | Nota en el registro de mantención           | Existe         |
| 5       | Correr todas las pruebas automáticas y el análisis estático                                                                | Semanal                 | npm run pruebas · npm run lint                | Malia           | Salida de la corrida                        | Existe         |
| 6       | Revisar la integración continua y las alertas de dependencias                                                              | Semanal                 | GitHub Actions · npm audit                    | Génesis         | Corrida en verde o defecto abierto          | Existe         |
| 7       | Probar la restauración del último respaldo en una base temporal (y, desde el 11-12-2026, del último respaldo horario de MongoDB) | Mensual (respaldo horario: cada vez que se repita la Tarea 2) | pg_restore y mongorestore a una base distinta; `npm run respaldo:probar-mongo-horario` para el horario | Catalina        | Informe de la prueba con el tiempo que tomó | Existe (local y en AWS). En el servidor de AWS: `infra/aws/respaldo-prueba.timer` instalado y habilitado; medido el 11-12-2026 (`evidencias/aws_2026-12-11/tarea2_respaldos.txt`): diario 1420 ms, horario de MongoDB 1579 ms. |
| 8       | Revisar dependencias desactualizadas y actualizar las menores con pruebas                                                  | Mensual                 | npm outdated · npm update                     | Génesis         | Pull request revisado y CI en verde         | Parcial        |
| 9       | Revisar cuentas activas: bajas, cambios de rol y segundo factor                                                            | Mensual                 | Pantalla Usuarios                             | Malia           | Lista revisada                              | Existe         |
| 10      | Repetir las pruebas manuales críticas (permisos, flujo completo, validación, segundo factor, celular)                      | Mensual                 | Protocolo PM-04, 05, 06, 10, 13 y 25          | Malia           | Fichas de ejecución                         | Existe         |
| 11      | Revisar los defectos abiertos y actualizar el manual de usuario                                                            | Mensual                 | evidencias/defectos.md · docs                 | Malia           | Registro actualizado                        | Existe         |
| 12      | Revisar en la Bitácora qué cuentas reales caen seguido en la espera progresiva por intentos fallidos (DEF-59); si una cuenta se repite, avisar a esa persona o generarle un enlace de restablecimiento | Mensual                 | Pantalla Bitácora · docs/VULNERABILIDADES_CONOCIDAS.md | Malia           | Nota en el registro de mantención           | Se implementa (desde el 05-12-2026) |
| 13      | Medir los índices con datos reales y buscar consultas lentas                                                               | Trimestral              | node rendimiento/indices.js                   | Catalina        | Salida guardada en evidencias               | Existe         |
| 14      | Cambiar el secreto de las sesiones (JWT) y revisar la clave del segundo factor                                             | Trimestral              | Archivo .env; script de rotación              | Génesis         | Registro del cambio                         | Parcial        |
| 15      | Exportar y archivar la Bitácora de más de 12 meses                                                                         | Trimestral              | mongodump de la colección                     | Catalina        | Archivo guardado y recuento                 | Se implementa  |
| 16      | Prueba de carga y revisión de tiempos de respuesta                                                                         | Trimestral              | npm run rendimiento (autocannon)              | Malia           | Salida guardada                             | Existe         |
| 17      | Revisar las versiones con soporte de Node.js, PostgreSQL y MongoDB y planificar actualizaciones mayores                    | Semestral               | Páginas oficiales de cada producto            | Génesis         | Decisión escrita                            | Se implementa  |
| 18      | Simulacro de recuperación total: instalar desde cero con la guía y restaurar el último respaldo                            | Semestral               | Guía de instalación (sección 8 del Informe 3) | Las tres        | Tiempo total y problemas encontrados        | Se implementa  |
| 19      | Revisar este plan y las nuevas necesidades de Kotoduo                                                                      | Semestral               | Reunión con Kotoduo                           | Las tres        | Plan actualizado                            | Se implementa  |
| 20      | Comprobar que `npm run admin:enlace` funciona de verdad (recuperación de acceso de Administración): generarle un enlace a una cuenta de prueba desechable y usarlo | Semestral | `npm run admin:enlace` (cuenta `[QA]`, se limpia después) | Génesis | Resultado en el registro de mantención, sin guardar el enlace | Se implementa (desde el 06-12-2026) |

Tabla 5. Tareas por evento.

| **Evento**                                    | **Qué se hace**                                                                                                                                                                                 | **Responsable**                                             | **Plazo**                 |
|-----------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------|---------------------------|
| Se reporta un defecto                         | Registrar el defecto con su severidad, reproducirlo, corregir con una prueba automática, revisar en pull request, esperar la integración continua y repetir la prueba que falló (ver sección 8) | Malia registra y verifica; otra integrante revisa el cambio | Según severidad (Tabla 6) |
| Entra o sale personal de Kotoduo              | Crear la cuenta con enlace de primer acceso o desactivarla; cambiar el rol si corresponde                                                                                                       | Malia, con Administración de Kotoduo                        | El mismo día              |
| Aviso de seguridad crítico en una dependencia | Actualizar, correr las pruebas y publicar                                                                                                                                                       | Génesis                                                     | 72 horas                  |
| La aplicación no inicia                       | Seguir la lista de arranque de la sección 9 y, si no se resuelve, restaurar el último respaldo                                                                                                  | Quien esté de turno                                         | Hasta 4 horas             |
| Se pierde o se sospecha filtrada una clave    | Rotar la clave afectada, cerrar sesiones y revisar la Bitácora                                                                                                                                  | Génesis                                                     | El mismo día              |
| Se pierde el acceso de la única cuenta de Administración | Generar un enlace con `npm run admin:enlace -- --correo <correo>` desde el servidor (o crear una nueva con `npm run admin:crear` si no queda ninguna); ver `docs/ADMINISTRACION_DEL_SISTEMA.md` | Génesis o Catalina, con acceso al servidor | El mismo día |

# 6. Respaldo y recuperación

**Objetivos (actualizados el 11-12-2026, Tarea 2 de esa sesión).** Perder como máximo **1 hora**
de datos y volver a operar en **4 horas o menos** desde cero. El objetivo de 1 hora reemplaza al de
24 horas de antes: en el servidor real de AWS, el respaldo diario combinado no bastaba para eso,
así que MongoDB pasó a respaldarse cada hora (ver más abajo); PostgreSQL ya lo cumplía solo con el
respaldo automático de RDS. En el equipo local (desarrollo, fuera de AWS) sigue rigiendo el
respaldo diario descrito abajo, con el objetivo anterior de 24 horas: ese entorno no tiene datos
reales de Kotoduo, así que no se le aplicó el mismo cambio.

**En AWS (servidor real, medido el 11-12-2026 — ver `evidencias/aws_2026-12-11/tarea2_respaldos.txt`
para el detalle y los comandos exactos).**

| Base | Mecanismo | RPO (pérdida máxima real) | RTO (tiempo de recuperación medido) |
|---|---|---|---|
| PostgreSQL (RDS) | Respaldo automático de RDS con restauración a un punto en el tiempo (PITR); retención 7 días. Sin cambios esta sesión (Tarea 2a era solo lectura). | **~3-5 minutos** (rezago real medido entre la hora del servidor y `LatestRestorableTime`). | **No medido** para una restauración real de RDS (crear una instancia nueva queda fuera de una tarea de "solo lectura"). Como mecanismo secundario (el `pg_dump`/`pg_restore` lógico diario de abajo), restaurar en una base de prueba tardó **1092 ms** — no representa el tiempo real de un PITR de RDS. |
| MongoDB (en la propia EC2, sin equivalente a RDS) | Respaldo propio nuevo cada hora (`mongodump` a S3, prefijo `mongo-horario/`, `infra/aws/respaldo-mongo-horario.timer`), además del respaldo diario combinado que ya existía. Retención por capas en S3: horario 2 días, diario 7 días (`infra/aws/respaldo-s3-lifecycle.json`). | **Hasta ~60 minutos** (antes: hasta 24 horas, con solo el respaldo diario). No hay PITR nativo porque Mongo no es un servicio administrado aquí. | **1579 ms** medidos de verdad (descarga de S3 1097 ms + `mongorestore` 482 ms) restaurando el último respaldo horario en una base temporal (`sst_restauracion_horario`), con los datos reales de hoy (382 eventos de Bitácora, 7 diseños). El respaldo diario combinado tardó 328 ms de `mongorestore`. |

Ninguno de estos tiempos de RTO es cero ni se afirma "sin pérdida": son los tiempos reales de
restaurar en una base **temporal** de prueba, con el volumen de datos de hoy (chico, de
demostración) — con datos de producción reales el `pg_restore`/`mongorestore` tomaría más tiempo, y
ese número habría que volver a medirlo entonces.

**Si se perdiera la EC2 completa (no solo los datos) — estimación honesta, NO MEDIDA, 12-12-2026.**
RDS (PostgreSQL) y los respaldos en S3 son recursos de AWS aparte: sobreviven aunque se destruya la
EC2, así que este escenario no implica perder los datos de PostgreSQL. Lo que hay que reconstruir es
la EC2 en sí (Node.js, el MongoDB propio y Nginx) y los secretos que solo viven ahí (nunca
respaldados, a propósito, por seguridad).

- Con script ya probado (hoy mismo, 12-12-2026, al corregir la dependencia `mongodb`): aprovisionar
  el sistema operativo (`infra/aws/servidor-preparar.sh`: Node 24, MongoDB 8, Nginx, AWS CLI,
  cliente `psql`), desplegar el código (el mismo comando de hoy: clonar desde GitHub + `npm ci`),
  instalar los temporizadores de respaldo (`infra/aws/respaldo-instalar-timers.sh`) y configurar
  Nginx (`infra/aws/nginx-configurar.sh`). Ninguno de estos scripts se ha cronometrado de punta a
  punta en un simulacro real de rearme completo.
- Sin script, manuales y **sin probar**: crear desde cero los usuarios de autenticación de MongoDB
  (no existe ningún script para esto en el repositorio; se hizo a mano la primera vez y esas
  credenciales solo viven en el servidor), reconstruir a mano `/etc/sst-kotoduo/.env` completo
  (`SST_JWT_SECRETO`, `SST_MFA_CLAVE` y las credenciales nuevas de Mongo; las de PostgreSQL sí se
  regeneran solas con `configurar-bases.sh`), y avisar a API Gateway del nuevo secreto
  `X-Origin-Verify` que Nginx genera de nuevo en el servidor nuevo (y, si la IP elástica no
  sobrevive, también la URL de la integración). Restaurar el último respaldo de Mongo sobre la base
  **real** (no una temporal) tampoco se ha probado así; solo se midió en bases temporales (tabla de
  arriba).
- **Estimación honesta: entre 3 y 6 horas**, si todo sale bien, dominada por esos pasos manuales y
  no por los scripts (que juntos no deberían tomar más de 30-40 minutos). El número real podría ser
  mayor: nunca se ha ejecutado este rearme completo como un simulacro cronometrado, y la cuenta de
  AWS Academy Learner Lab agrega su propia variable (sesiones que vencen, posible pérdida de la IP
  elástica) que tampoco se ha puesto a prueba.

**En el equipo local (desarrollo).** Perder como máximo **24 horas** de datos (un respaldo completo
por día) y volver a operar en **4 horas o menos** desde cero. Son objetivos del plan: se comprueban
con la prueba de restauración mensual y el simulacro semestral.

**Qué se respalda.** La base sst_kotoduo de PostgreSQL (formato de pg_dump), la base sst_kotoduo de MongoDB con GridFS (los PDF de diseño están dentro de la base) y el archivo .env. **La clave SST_MFA_CLAVE se guarda aparte**, en un administrador de contraseñas: si se guardara junto al respaldo, quien robe el respaldo tendría los secretos del segundo factor y la clave para abrirlos.

**Dónde se guarda (regla 3-2-1).** Tres copias: la del computador (en una carpeta fuera del repositorio), una en un disco externo cifrado y una en almacenamiento en la nube del equipo, cifrada antes de subirla. Los respaldos contienen datos de las cuentas, por eso nunca se suben a GitHub.

**Cuánto tiempo se guardan.** 7 respaldos diarios, 4 semanales y 3 mensuales; los más antiguos se borran.

> PostgreSQL (con el rol dueño; la clave se entrega por variable de entorno, nunca en el comando)
>
> pg_dump -h 127.0.0.1 -p 5432 -U sst_propietario -Fc -f respaldos\sst_kotoduo_AAAA-MM-DD.dump sst_kotoduo
>
> MongoDB (con el usuario de administración)
>
> mongodump --uri="\<URI de administración\>" --db sst_kotoduo --gzip --archive=respaldos\mongo_AAAA-MM-DD.gz
>
> Prueba de restauración (a bases temporales, sin tocar las reales)
>
> pg_restore -h 127.0.0.1 -U sst_propietario -d sst_restauracion respaldos\sst_kotoduo_AAAA-MM-DD.dump
>
> mongorestore --uri="\<URI de administración\>" --gzip --archive=respaldos\mongo_AAAA-MM-DD.gz --nsFrom="sst_kotoduo.\*" --nsTo="sst_restauracion.\*"

**Cómo se prueba que sirve.** Después de restaurar en las bases temporales se cuentan las filas de las tablas principales, se comprueba que un diseño enviado conserva su vínculo (diseno.ref_documento con su propuesta en MongoDB y su archivo en GridFS) y se anota cuánto tardó. Un respaldo que nunca se restauró no se considera válido.

**Recuperación total, paso a paso.** (1) Instalar Node.js, PostgreSQL y MongoDB con la guía de instalación. (2) Restaurar PostgreSQL. (3) Iniciar MongoDB con npm run mongo:iniciar y restaurarlo. (4) Copiar el .env y la clave del segundo factor desde su lugar seguro. (5) Ejecutar npm run verificar. (6) Ejecutar npm run demo y abrir un trabajo con su archivo de diseño.

# 7. Actualizaciones y seguridad

- **Dependencias.** La integración continua ya ejecuta el análisis estático sin avisos, npm audit sobre las dependencias de producción y la búsqueda de secretos con gitleaks en cada cambio. Cada mes se revisan las desactualizadas con npm outdated y se actualizan las menores con las pruebas en verde. Las mayores se planifican y se prueban en una rama aparte.

- **Node.js, PostgreSQL y MongoDB.** Cada seis meses se revisa en las páginas oficiales qué versiones tienen soporte. Se actualiza primero en una copia con un respaldo reciente, se corre npm run verificar y npm run pruebas, y solo después en el equipo principal. Las actualizaciones menores de PostgreSQL y MongoDB se aplican con prioridad por ser de seguridad.

- **Claves.** El secreto de las sesiones (SST_JWT_SECRETO) se cambia cada tres meses; al cambiarlo se cierran todas las sesiones, lo que es aceptable. La clave del segundo factor (SST_MFA_CLAVE) no se cambia sin un script que descifre con la clave vieja y cifre con la nueva; ese script se agrega con este plan. Las claves nunca se escriben en el repositorio ni en este tipo de documentos.

- **Cuentas.** Cada mes Administración revisa las cuentas activas. Los cambios de rol y las bajas se hacen el mismo día. La verificación en dos pasos se mantiene activa para Administración y Producción.

- **Bitácora.** La Bitácora es de solo inserción y crece. Cada tres meses se exporta y archiva lo que tenga más de 12 meses; se conserva el archivo, no se edita.

# 8. Corrección de errores

Cada defecto sigue el mismo camino, que ya usamos durante el desarrollo (registro en evidencias/defectos.md, DEF-01 a DEF-57):

1.  Se **registra** con su número, dónde se encontró, qué pasó y qué severidad tiene.

2.  Se **reproduce** y se confirma la causa en el código, no solo la sospecha.

3.  Se **corrige** y se agrega una prueba automática que fallaba antes y pasa después.

4.  Otra integrante **revisa** el cambio en un pull request; la integración continua corre las pruebas.

5.  Se **repite la prueba** donde apareció y se guarda la evidencia. El registro del fallo no se borra.

Tabla 6. Severidad y plazos de atención.

| **Severidad** | **Cuándo**                                                | **Primera respuesta** | **Plazo de solución**                           |
|---------------|-----------------------------------------------------------|-----------------------|-------------------------------------------------|
| Alta          | Pone en riesgo datos o seguridad, o el sistema no inicia  | 4 horas hábiles       | 24 horas hábiles, o una mitigación en ese plazo |
| Media         | Una función no sirve bien pero hay otra forma de trabajar | 1 día hábil           | 5 días hábiles                                  |
| Baja          | Detalle de claridad o de estilo                           | 1 semana              | En la siguiente revisión mensual                |

**Ejemplo real.** El hallazgo HM-01 (el servidor aceptaba \<script\> en textos libres) se clasificó Alta. Se corrigió con una validación en el servidor y en el navegador, una prueba automática por campo y la repetición de la prueba PM-06.

# 9. Operación diaria y lista de arranque

Dos incidentes reales de este proyecto muestran por qué existe esta lista: un servidor desactualizado respondía con pantallas nuevas (DEF-24), y durante los ensayos de la demostración MongoDB no estaba activo y la aplicación no iniciaba, porque MongoDB arranca con un comando y no como servicio de Windows. Por eso el orden es siempre el mismo:

1.  Comprobar que el servicio **postgresql-x64-16** está en Running.

2.  Ejecutar **npm run mongo:iniciar** (si MongoDB ya estaba activo, lo dice y no hace nada más).

3.  Ejecutar **npm run verificar**: deben salir 13 de 13 verificaciones en OK.

4.  Ejecutar **npm run demo** y abrir http://localhost:3000. Dejar esa terminal abierta.

5.  Tras cualquier cambio de código, **reiniciar el servidor** y refrescar el navegador con Ctrl + F5.

**Mejora planificada:** dejar MongoDB como servicio de Windows de inicio automático, para que el paso 2 desaparezca (tarea de Génesis en el primer mes).

# 10. Escalabilidad y evolución

El sistema es un monolito modular (auth, trabajos, diseños, panel, usuarios, auditoría y catálogos), lo que permite crecer por etapas sin reescribirlo:

Tabla 7. Ruta de evolución.

| **Etapa**           | **Qué cambia**                                                                                                                                               | **Cuándo se pasa a la siguiente**                                              |
|---------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------|--------------------------------------------------------------------------------|
| A. Hoy              | Un computador local con las dos bases; respaldos programados                                                                                                 | Cuando Kotoduo quiera usarlo en la planta, con varias personas a la vez        |
| B. Piloto en planta | Un equipo dedicado en la red de la empresa, con MongoDB como servicio automático, respaldos y las pruebas de carga repetidas                                 | Cuando el piloto muestre tiempos de respuesta o disponibilidad que no alcancen |
| C. Nube             | PostgreSQL administrado (Cloud SQL) y los archivos de diseño en almacenamiento de objetos (Cloud Storage), como en el diseño original; respaldos gestionados | Cuando se necesite disponibilidad externa o crezca el volumen de archivos      |
| D. Funciones nuevas | Avisos por correo, asignación explícita de etapas por Producción, más de una persona por etapa y segundo factor obligatorio desde el primer ingreso          | Según lo que Kotoduo priorice en la revisión semestral                         |

**Datos para decidir.** Cada trimestre se mide con npm run rendimiento y node rendimiento/indices.js. La medición del 24-11-2026 con 5.000 trabajos sintéticos mostró que solo el índice del listado por estado mejora de forma estable (cerca de 93 %); las otras dos consultas se vuelven a medir con datos reales antes de decidir si cambian.

# 11. Recursos, esfuerzo e indicadores

**Recursos.** El software es de código abierto (Node.js, PostgreSQL, MongoDB Community, Git), sin costo de licencia. Se necesita un disco externo y una cuenta de almacenamiento en la nube para la copia externa; el costo depende del volumen y se define antes de la etapa B. **Esfuerzo estimado:** unas 12 horas al mes para todo el equipo, cerca de 4 por integrante: revisiones semanales rotativas (4 horas), tareas mensuales (4 horas), tareas trimestrales y semestrales repartidas (2 horas) y reserva para correcciones (2 horas).

Tabla 8. Indicadores de mantención.

| **Indicador**                                          | **Meta**                         | **Valor al 24-11-2026**                                                                                                                                                                         |
|--------------------------------------------------------|----------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Respaldos diarios exitosos                             | 100 %                            | 1 de 1 ejecución manual el 02-12-2026 (PostgreSQL 68 008 bytes; MongoDB 5 476 918 bytes; 0,7 s). La programación diaria automática todavía no está instalada. Evidencia: evidencias/respaldo_2026-12-02 |
| Restauración probada                                   | Una vez al mes; menos de 4 horas | 1 382 ms el 02-12-2026 (PostgreSQL 882 ms + MongoDB 500 ms) con datos de demostración; coincidencia total con la base real. Evidencia: evidencias/respaldo_2026-12-02                           |
| Pruebas automáticas en verde                           | 100 %                            | 133 de 133 en 24 suites (06-12-2026, tras la revisión de UX por perfil — "PROMPT 4")                                                                                                           |
| Cobertura de líneas                                    | Al menos 90 %                    | 98,17 % (06-12-2026)                                                                                                                                                                            |
| Verificación del entorno                               | 13 de 13                         | 13 de 13                                                                                                                                                                                        |
| Defectos de severidad alta abiertos                    | 0                                | 0 (DEF-50 a DEF-61 corregidos y verificados)                                                                                                                                                    |
| Dependencias de producción con alerta moderada o mayor | 0                                | Se revisa en cada cambio con npm audit                                                                                                                                                          |

# 12. Riesgos y contingencias

Tabla 9. Riesgos y respuesta.

| **Riesgo**                               | **Qué hacemos**                                                                                                                                                              |
|------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| El computador falla o se pierde          | Se restaura desde el disco externo o la copia en la nube con el procedimiento de recuperación total (objetivo: 4 horas).                                                     |
| MongoDB no inicia o se pierde el proceso | Seguir la lista de arranque; si los datos están dañados, restaurar el último respaldo en una base temporal y comparar.                                                       |
| Se pierde la clave SST_MFA_CLAVE         | Las cuentas con segundo factor no pueden usarlo: Administración lo desactiva por cuenta y cada persona lo vuelve a activar. Por eso la clave se respalda en un lugar seguro. |
| Una dependencia tiene una vulnerabilidad | La integración continua la detecta; se actualiza y se prueba en 72 horas si es crítica.                                                                                      |
| Un cambio rompe el sistema               | Los cambios van por pull request con revisión y pruebas; si ya se publicó, se vuelve a la versión anterior con Git y se repite la prueba.                                    |
| Un respaldo está dañado y nadie lo notó  | Por eso la restauración se prueba cada mes y no solo se guarda el archivo.                                                                                                   |

# 13. Qué ya existe y qué agrega este plan

Tabla 10. Estado actual y aporte del plan.

| **Ya existe y se usa**                                                 | **Lo agrega este plan (se implementa)**                                         |
|------------------------------------------------------------------------|---------------------------------------------------------------------------------|
| Pruebas automáticas (98) y análisis estático en cada cambio            | Respaldo diario programado de las dos bases y su prueba de restauración mensual |
| npm run verificar (13 verificaciones del entorno)                      | MongoDB como servicio de inicio automático                                      |
| Integración continua con npm audit y búsqueda de secretos              | Script para rotar la clave del segundo factor                                   |
| Registro de defectos (DEF-01 a DEF-57) y protocolo de pruebas manuales | Archivo periódico de la Bitácora y simulacro de recuperación total              |
| Mínimo privilegio en las bases y Bitácora de solo inserción            | Registro de mantención con las notas de cada revisión                           |
| Guía de instalación, manual de usuario y documentación de cambios      | Revisión semestral de versiones y de este plan                                  |
