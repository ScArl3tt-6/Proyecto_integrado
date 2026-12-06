# Bitácora de sesiones

Una entrada por cada sesión de trabajo con Claude Code, de la más reciente a la más antigua.
No se borran entradas anteriores aunque algo se corrija después.

---

## 05-12-2026 (sesión 4) — Espera progresiva (DEF-59), modo demostración, Paso 2 en AWS (con DEF-60) y Paso 4 (QA funcional exhaustiva)

- **Participantes:** Catalina Quezada (identidad de git configurada en esta sesión). No se confirmó
  explícitamente con el resto del equipo quiénes más participaron hoy; si Génesis Quezada o Malia
  Cabrera también trabajaron en esta sesión, falta agregarlas como coautoras de los commits de hoy.
- **Objetivo:** ejecutar de punta a punta el encargo de la sesión (encender el modo demostración,
  verificar los enlaces de Administración, reemplazar el bloqueo fijo de intentos fallidos por una
  espera progresiva, hacer una revisión funcional exhaustiva de las 10 pantallas en los 5 perfiles
  contra el servidor real de AWS, y dejar la documentación al día), corrigiendo cualquier defecto
  real que apareciera en el camino.
- **Qué se hizo:**
  - **Espera progresiva por intentos fallidos (DEF-59).** `src/dominio/politicaBloqueo.js` reemplaza
    el bloqueo fijo (5 intentos → 15 minutos) por una tabla que crece con cada intento: 1, 5, 15, 60,
    360 y 1440 minutos desde el 3.º al 8.º intento en adelante (tope en 24 horas). El contador nunca
    se reinicia solo; se reinicia con un ingreso correcto o con un enlace de restablecimiento. El
    servidor ahora responde 429 con `Retry-After` (en vez de 401) mientras la espera esté vigente,
    reutilizando la cuenta regresiva que ya existía en la interfaz. Pruebas nuevas en
    `tests/unit/politicaBloqueo.test.js` y `tests/seguridad/bloqueoProgresivo.test.js` (CP-94 a
    CP-98); dos pruebas antiguas (CP-68 de MFA, CP-63 de restablecimiento) se corrigieron porque
    esperaban el código viejo (401) donde ahora corresponde 429.
  - **Modo demostración (Paso 1).** Se encendió `SST_MODO_DEMO=1` en el servidor real, pensado para
    quedar así hasta el día de la presentación: **hay que apagarlo con `infra/aws/demo-apagar.sh`
    el viernes 11-12-2026**. Verificado con Playwright contra la URL pública: los 5 botones de perfil
    autocompletan correo y contraseña y permiten entrar sin errores de consola.
  - **Enlaces de Administración (Paso 2) y DEF-60.** Al verificar que Administración puede crear una
    cuenta y generarle un enlace de primer acceso, la creación de la cuenta falló con
    `500` contra el servidor real: `scripts/db/crear-base-postgres.js` nunca le había dado permisos a
    `sst_app` sobre la tabla `restablecimiento_contrasena` (un olvido de la Fase 1, nunca detectado
    porque las pruebas automáticas corren con el rol dueño del esquema). Se corrigió en el script de
    creación, en la migración de una base ya existente, con una migración nueva de una sola vez
    (`scripts/db/corregir-permisos-restablecimiento.js`, ya aplicada a la RDS real) y ampliando
    `npm run verificar` para que compruebe los privilegios reales de `sst_app` por tabla. De paso se
    encontró y corrigió un segundo defecto: ni esas migraciones ni `verificar-entorno.js` pasaban
    opciones TLS al conectarse a Postgres, así que fallaban contra la RDS real (que exige
    `sslmode=verify-full`) con "no encryption". Con ambos corregidos, el Paso 2 completo (crear
    cuenta, enlace de primer acceso, enlace de restablecimiento, desactivar la cuenta) quedó en
    31/31 comprobaciones en OK contra la URL pública.
  - **Revisión funcional exhaustiva (Paso 4).** `scripts/verificacion-qa-funcional-aws.js` recorrió,
    con Playwright y contra la URL pública real, las 10 pantallas para los 5 perfiles (Ingreso,
    Vendedor, Diseño, Producción, Operario, Administración), los límites de permisos entre roles, y
    la pantalla de "Mis actividades" a 390 y 344 px de ancho: 53/53 comprobaciones en OK. No se
    encontró ningún defecto nuevo en la aplicación (los dos fallos del primer intento eran selectores
    equivocados del propio script de verificación, no de la aplicación).
  - **Limpieza de los datos de prueba.** Todo trabajo creado durante el Paso 4 quedó marcado con el
    prefijo `[QA] ` en la descripción. Como la aplicación no puede borrar y la Bitácora es de solo
    inserción, se creó `scripts/db/limpiar-datos-qa.js` (`infra/aws/limpiar-datos-qa.sh`), que borra
    con el rol propietario de PostgreSQL y el usuario administrador de MongoDB —nunca desde la
    aplicación— los trabajos `[QA]` y lo que depende de ellos, las cuentas desechables
    `qa-...@kotoduo.test`, sus propuestas y archivos en Mongo, y los eventos de bitácora
    correspondientes. Ejecutado en el servidor real: borró 3 trabajos de prueba (de los tres intentos
    de este mismo script hasta que quedó bien armado), 3 propuestas, 3 archivos de GridFS y 22
    eventos; los conteos finales quedaron en 0. No hizo falta el script de respaldo
    (`reiniciar-datos-demo.sh`): el aislamiento por el prefijo `[QA] `/correo `qa-...` alcanzó para
    limpiar todo sin tocar los datos de demostración reales.
  - `docs/PLAN_DE_MANTENCION.md`: se agregó la tarea mensual 12 (revisar en la Bitácora qué cuentas
    reales caen seguido en la espera progresiva) y se renumeraron las tareas 12 a 18 anteriores.
- **Commits generados (rama `feature/funcionalidad-completa`, sin push):**
  1. `913dd16` — Agrega espera progresiva por intentos fallidos (DEF-59).
  2. `625900c` — Pruebas y documentación de la espera progresiva (DEF-59).
  3. `8f39a5b` — Paso 1 y Paso 2: modo demostración encendido y enlaces de Administración verificados en AWS.
  4. `8b53698` — Corrige DEF-60: `sst_app` sin permisos sobre `restablecimiento_contrasena` en la RDS real.
  5. `f342321` — Paso 4: revisión funcional exhaustiva en AWS y limpieza de datos de QA.
  El orden de commits quedó distinto del que pedía el encargo (demostración/enlaces → bloqueo →
  pruebas/documentación → correcciones → evidencia QA): el bloqueo y sus pruebas se adelantaron
  porque se armaron primero. Se decidió no reordenar con un `rebase` para no arriesgar commits ya
  hechos solo por prolijidad; queda documentado aquí en vez de corregido.
- **Decisiones tomadas:**
  - El bloqueo progresivo responde siempre 429 con `Retry-After` mientras la espera esté vigente, en
    vez de 401, porque son casos distintos (cuenta en espera vs. credenciales incorrectas) y el
    cliente ya sabía mostrar la cuenta regresiva con ese código.
  - La limpieza de datos de QA se hace con un script server-side con el rol propietario y el usuario
    administrador, nunca desde la aplicación ni reutilizando `db:reiniciar`.
- **Pendiente para la próxima sesión:**
  - Confirmar con el resto del equipo quién participó hoy y agregar las coautorías que falten.
  - Apagar el modo demostración con `infra/aws/demo-apagar.sh` el mismo día de la presentación
    (viernes 11-12-2026).
  - Decidir si conviene reordenar el historial de commits de esta sesión (hoy documentado como
    desviación, no corregido).
  - Catalina debe hacer el `push` de la rama y otra integrante debe revisar la solicitud de
    incorporación.

---

## 04-12-2026 (sesión 3) — RDS creado, aplicación activa en AWS y Paso 6 (verificación E2E) completo

- **Participantes:** Catalina Quezada, Génesis Quezada y Malia Cabrera (según lo indicado en la sesión).
- **Objetivo:** continuar desde la sesión 2 (bloqueada por la contraseña maestra de RDS): crear la
  base y los roles en RDS, iniciar la aplicación, habilitar los timers de respaldo y completar el
  Paso 6 (verificación de extremo a extremo contra el servidor público).
- **Qué se hizo:**
  - La contraseña maestra de RDS se leyó una sola vez desde un archivo local fuera del repositorio
    (nunca impresa ni guardada en ningún archivo del proyecto) y se envió por entrada estándar de
    SSH a `infra/aws/configurar-bases.sh`. Quedaron creados: la base `sst_kotoduo`, los roles
    `sst_propietario`, `sst_app` y `sst_pruebas`, el esquema y los datos de catálogo, con TLS
    obligatorio (confirmado `sslmode=verify-full`, TLS 1.3 — evidencia en
    `evidencias/aws_2026-12-04/paso6_psql_tls.txt`).
  - **Defecto real encontrado y corregido:** tres scripts más (además de `src/servidor.js`, ya
    corregido en la sesión 2) abrían su propia conexión a PostgreSQL sin las credenciales TLS de
    RDS y fallaban contra `pg_hba.conf` ("no encryption"): `scripts/sembrar-demo.js`,
    `scripts/respaldo/comun.js` (`versionMayorPg`) y `scripts/respaldo/respaldar.js` /
    `probar-restauracion.js` (`pg_dump`/`pg_restore`, que leen `PGSSLMODE`/`PGSSLROOTCERT`, no
    banderas). Se centralizó en `opcionesSslPg()` (`scripts/respaldo/comun.js`) para no repetir la
    lógica cuatro veces. 108/108 pruebas siguieron en verde después de cada corrección.
  - Datos de demostración sembrados con `npm run demo:sembrar` (con `NODE_ENV=development` solo para
    esa ejecución puntual, nunca persistido en el `.env` del servidor, que sigue en `production`) y
    luego apagados (`SST_MODO_DEMO=0`) al terminar el Paso 6.
  - `sst-kotoduo.service` iniciado y activo. Timers `respaldo-diario.timer` y `respaldo-prueba.timer`
    habilitados y probados manualmente contra RDS/S3/MongoDB reales con éxito (subida a
    `s3://sst-kotoduo-respaldos-7x4k2/` confirmada con `aws s3 ls`; restauración de prueba con
    coincidencia total de filas/documentos y vínculo diseño↔GridFS en 5/5 — evidencia en
    `evidencias/aws_2026-12-04/respaldo_servidor_real.txt`).
  - **Paso 6 (`scripts/verificacion-e2e-aws.js`, Playwright contra `http://18.211.57.43`):** 10/10
    comprobaciones en verde (sin cabecera → 403; mensaje único ante clave mala; `<script>`
    rechazado; recorrido completo Jorge → Valentina con PDF → Marcela → Luis, con Luis bloqueado en
    `#/panel`; vista a 390 px). Evidencia (capturas y `paso6_resultados.txt`) en
    `evidencias/aws_2026-12-04/`.
  - **Dos defectos reales encontrados y corregidos durante el Paso 6** (no eran ruido de consola):
    1) el CSP por defecto de Helmet traía `upgrade-insecure-requests`, que reescribía a `https:`
       cada recurso relativo (CSS/JS) y dejaba la página sin cargar nunca por completo en un
       navegador real mientras el servidor sirva solo por HTTP (`src/app.js`); se desactivó esa
       directiva hasta que haya HTTPS de verdad delante.
    2) la cookie de sesión se marcaba `Secure` solo por `NODE_ENV=production`, sin importar si la
       conexión era HTTP o HTTPS; un navegador real descarta sin aviso una cookie `Secure` recibida
       por HTTP, así que el inicio de sesión respondía 200 pero no dejaba sesión real
       (`src/modulos/auth/rutasAutenticacion.js`): ahora usa `req.secure` (ya correcto gracias al
       `trust proxy` + `X-Forwarded-Proto` de Nginx), que pasará a `true` solo cuando haya HTTPS.
  - Durante la depuración también se encontraron y corrigieron dos errores propios del script de
    verificación (no de la aplicación): `locator.isVisible()`/`isHidden()` no esperan a que el
    elemento aparezca o desaparezca (son una foto instantánea), y algunos botones de confirmación de
    diálogo necesitaban `exact: true` para no confundirse con el botón que abre el diálogo.
  - `docs/DESPLIEGUE_AWS.md` e `infra/aws/RECURSOS.md` actualizados: ya no describen RDS/la
    aplicación como bloqueados.
- **Commits generados (rama `feature/funcionalidad-completa`, sin push):** TLS en siembra/respaldo
  (`5bac546`, `5e60284`), corrección del CSP (`dde8af1`), corrección de la cookie `Secure`
  (`ce9e040`), script y evidencia del Paso 6 (`35c4f39`), más este commit de documentación.
- **Decisiones tomadas:**
  - Los dos defectos del Paso 6 se corrigieron en el código de la aplicación (no se parchó solo el
    script de verificación), porque afectan a cualquiera que abra el sitio en un navegador real
    mientras no haya HTTPS, no solo a Playwright.
  - `upgrade-insecure-requests` y el flag `Secure` de las cookies quedan atados a la conexión real
    (sin HTTPS, por ahora) en vez de a un valor fijo, para que ambos se activen solos el día que
    haya HTTPS de verdad delante (API Gateway), sin tocar este código de nuevo.
- **Pendiente para la próxima sesión:**
  - Correr `npm run lint && npm run pruebas` una vez más antes de cerrar (ver resumen final del
    chat) y, si hay URL de API Gateway con HTTPS, actualizar `SST_URL_BASE` y reconsiderar activar
    de nuevo `upgrade-insecure-requests`.
  - Catalina debe hacer el `push` de la rama `feature/funcionalidad-completa` desde su propia cuenta,
    y alguna integrante distinta de quien programó debe revisar la solicitud de incorporación.
  - Repetir el Paso 6 (y la Fase 3 de accesibilidad con `@axe-core/playwright`) cuando exista HTTPS.

---

## 04-12-2026 (sesión 2) — Despliegue en AWS por SSH: servidor preparado, RDS bloqueado por la contraseña

- **Participantes:** Catalina Quezada, Génesis Quezada y Malia Cabrera (según la instrucción de la sesión).
- **Objetivo:** configurar por SSH el servidor EC2 ya creado a mano (`sst-kotoduo-backend`,
  `i-02b5d0912dff0f097`), dejando Nginx, MongoDB propio y el código desplegados, y preparar (sin
  ejecutar todavía) la creación de la base y los roles en RDS.
- **Diagnóstico:** `aws --version` sigue sin estar instalado localmente (no hacía falta esta vez: el
  trabajo es por SSH, no por el CLI de AWS). SSH con la llave del proyecto funcionó de inmediato
  (Ubuntu 24.04.5, acceso con `sudo` sin contraseña). **Bloqueo real:** `$env:SST_RDS_CLAVE_MAESTRA`
  no estaba definida en esta sesión de PowerShell (el equipo debía definirla antes de abrir Claude
  Code); nunca se pidió ni se intentó adivinar.
- **Qué se hizo:**
  - **Código local (con pruebas, 108/108 en verde):** `SST_PG_SSL`/`SST_PG_CA` para TLS
    `sslmode=verify-full` contra RDS (`src/db/postgres.js`); `SST_TRUST_PROXY` configurable y
    apagado por defecto, en vez del `trust proxy` fijo que había antes (`src/app.js`); el servidor
    ahora escucha solo en `127.0.0.1` (`src/servidor.js`); `scripts/db/crear-base-postgres.js`
    acepta `SST_PG_ADMIN_USUARIO` (en RDS el usuario maestro no es "postgres") y TLS;
    `scripts/respaldo/respaldar.js` sube los respaldos a S3 con `aws s3 cp` cuando existe
    `SST_RESPALDO_S3`. `npm audit` encontró 1 vulnerabilidad **crítica** real (`cross-spawn`, vía
    `argon2`→`cross-env`) al instalar en el servidor; corregida con `npm audit fix` (sin romper
    nada). Quedan 21 moderadas en `devDependencies` (`jest`/`autocannon`), sin corregir a propósito
    porque exigen versión mayor y nunca llegan al servidor — documentadas en
    `docs/VULNERABILIDADES_CONOCIDAS.md`.
  - **Defecto real encontrado y corregido:** `git archive` en Windows convertía LF a CRLF al
    exportar `infra/aws/*.sh` y los `.timer`/`.service`, aunque el blob guardado en git ya era LF;
    rompía los scripts en bash en el servidor (`set: pipefail: invalid option name`). Se corrigió
    con `.gitattributes` (`eol=lf`) y se verificó exportando de nuevo antes de continuar.
  - **Servidor real, ejecutado y verificado:** Node 24.23.0, Nginx 1.24.0, PostgreSQL client 16.15,
    MongoDB 8.0.38 + Database Tools 100.20.1, AWS CLI 2.43.2 instalados
    (`infra/aws/servidor-preparar.sh`); usuario de servicio `sst`, `/opt/sst-kotoduo`,
    `/etc/sst-kotoduo`. MongoDB propio activo solo en `127.0.0.1:27027` con `--auth`
    (`mongodb-sst.service`), con sus tres usuarios ya creados (`sst_admin`, `sst_app`,
    `sst_pruebas`). Código desplegado con `git archive` por SSH (`infra/aws/desplegar-codigo.ps1`,
    sin GitHub) y `npm ci --omit=dev`. Nginx como proxy inverso con el control `X-Origin-Verify`
    (`infra/aws/nginx-configurar.sh`): confirmado que sin la cabecera correcta responde 403.
    `/etc/sst-kotoduo/.env` ya tiene `SST_MONGO_*`, `SST_JWT_SECRETO` y `SST_MFA_CLAVE` (generados en
    el servidor, nunca mostrados). Confirmada la conectividad TCP al puerto 5432 de RDS desde la
    EC2 (sin la contraseña: solo se probó que la red llega).
  - **Bloqueado:** crear la base `sst_kotoduo` y los roles en RDS (`infra/aws/configurar-bases.sh`,
    listo pero no ejecutado), por lo que `sst-kotoduo.service` está instalado y habilitado pero sin
    iniciar, y los timers de respaldo instalados pero sin habilitar. El Paso 6 (verificación de
    extremo a extremo con Playwright) tampoco se pudo hacer: necesita la aplicación corriendo.
  - **Documentación:** `docs/DESPLIEGUE_AWS.md` (nuevo, diagrama Mermaid, decisiones, costos,
    conexión), `infra/aws/RECURSOS.md` (nuevo), `docs/VULNERABILIDADES_CONOCIDAS.md` ampliado,
    `docs/PLAN_DE_MANTENCION.md` (tareas 1 y 7: estado real en AWS, sin marcarlas "Existe" sin que
    funcionen), README con un enlace a lo anterior.
  - Copias locales fuera del repositorio, con permisos restringidos al usuario actual, nunca
    mostradas en esta conversación: `%USERPROFILE%\sst-origen.txt` (secreto de `X-Origin-Verify`) y
    `%USERPROFILE%\sst-claves-servidor.txt` (`SST_JWT_SECRETO` y `SST_MFA_CLAVE` del servidor).
- **Decisión:** no se forzó la contraseña de RDS por ninguna vía (ni se pidió en el chat, ni se leyó
  de un lugar donde pudiera haber quedado escrita). Se avanzó con todo lo que no depende de ella.
- **Pendiente para la próxima sesión:** definir `$env:SST_RDS_CLAVE_MAESTRA` en la misma terminal
  donde se abra Claude Code y ejecutar `infra/aws/configurar-bases.sh` (contraseña por entrada
  estándar); después, iniciar `sst-kotoduo.service`, habilitar los timers de respaldo, actualizar
  `SST_URL_BASE` cuando exista la URL de API Gateway, y recién ahí el Paso 6 (verificación E2E) y la
  Fase 3 de accesibilidad con `@axe-core/playwright` contra el sistema ya desplegado.

---

## 04-12-2026 — Despliegue en AWS (en curso): diagnóstico, login de demostración y tamaño de archivo configurable

- **Participantes:** Catalina Quezada, Génesis Quezada y Malia Cabrera (según la instrucción de la sesión).
- **Objetivo:** dejar SST Kotoduo desplegado en AWS para la presentación del 11-12-2026, con URL
  pública, HTTPS, datos de demostración, consultas SQL contra RDS y un login de demostración con
  botones por rol.
- **Bloqueo real (Fase 0, no avanza sin esto):** AWS CLI v2 no está instalado en esta máquina (ni en
  PATH ni en las rutas típicas de instalación; `winget` tampoco lo encuentra). Por diseño de la
  propia Fase 0 ("no avances si falla"), toda la Fase 1 (infraestructura: EC2, RDS, S3, API Gateway,
  CloudWatch/SNS) queda detenida hasta que el equipo instale la CLI (`winget install
  Amazon.AWSCLI`) y ejecute `aws configure` con sus propias credenciales (nunca las pide ni las ve
  el asistente).
- **Qué se hizo mientras tanto (no depende de AWS):**
  - **Fase 2, login de demostración:** variable `SST_MODO_DEMO` (apagada por defecto); con ella
    encendida, `GET /api/demo/cuentas` (`src/modulos/demo/rutasDemo.js`) lee `.demo-credenciales.txt`
    (lo genera `npm run demo:sembrar`, nunca el repositorio) y excluye cuentas con la verificación en
    dos pasos activada; apagada, responde 404. Botones por rol en la pantalla de ingreso
    (`web/js/pantallas/ingreso.js`) que solo rellenan correo/contraseña (la persona igual presiona
    "Ingresar"). Riesgo documentado en `docs/VULNERABILIDADES_CONOCIDAS.md` (nuevo). Scripts
    `infra/aws/demo-encender.sh` y `demo-apagar.sh` para el servidor (todavía no probados en un
    servidor real, porque no existe uno).
  - **Tamaño máximo de archivo de diseño configurable:** `SST_ARCHIVO_MAX_MB` (15 por defecto; en AWS
    será 9, por el límite de 10 MB de API Gateway HTTP). Se sacó el límite fijo de
    `src/dominio/archivosDiseno.js` (ahora `crearValidadorArchivoDiseno(bytes)`), se actualizó el
    esquema de validación de `src/modulos/disenos/rutasDisenos.js`, se expuso en `GET /api/catalogos`
    para que la pantalla de "Enviar propuesta" muestre y valide el límite real en vez de uno fijo.
  - Pruebas nuevas para ambas cosas (unitarias e integración); `npm run lint` y `npm run pruebas`
    quedan en verde (106 pruebas).
- **Decisiones tomadas:** el login de demostración consulta la base en cada solicitud (no cachea)
  para poder excluir cuentas con MFA activado de forma confiable; el límite de archivo se inyecta
  desde `entorno` en vez de leer `process.env` directo en el dominio, igual que ya hacía
  `entorno.claveMfa`.
- **Pendiente para la próxima sesión (todo lo que depende de la Fase 1):** instalar AWS CLI y
  correr `aws configure`; recién ahí seguir con los grupos de seguridad, RDS, EC2, API Gateway, S3,
  CloudWatch/SNS, los túneles, las consultas SQL de la presentación, la verificación de extremo a
  extremo contra la URL pública, y las partes de la Fase 3 que necesitan esa URL (ZAP contra la URL
  pública). Las partes de Fase 3 que no dependen de AWS (axe-core, `npm audit`, SAST) quedan para
  continuar en cuanto se retome esta sesión.

---

## 16 al 18-11-2026 — Fase 1: materiales, archivos reales, restablecimiento, cierre por inactividad, MFA

- **Participantes:** Catalina Quezada, Génesis Quezada. (Malia Cabrera tiene la invitación como
  colaboradora de GitHub, pero sus commits no llevan todavía su línea `Co-authored-by` porque aún
  no confirma un correo válido; su usuario de GitHub es `estudmaliacabrerab-dotcom`.)
- **Objetivo:** terminar la Fase 1 completa (`docs/PLAN_FASES.md`): materiales, archivos reales de
  diseño (GridFS), y las cuatro funcionalidades de seguridad pendientes (cierre por inactividad,
  restablecimiento de contraseña, MFA, matriz de trazabilidad), más una auditoría honesta de UX de
  los 5 perfiles.
- **Qué se hizo (resumen; el detalle completo está en los documentos citados):**
  - **Materiales** (RF-08) y **archivos reales en GridFS** (RF-02), ambos terminados y probados.
  - **Crisis DEF-11:** el equipo reportó "Datos de entrada inválidos" con un caso real; se
    reprodujo con navegador real, se encontraron dos causas reales distintas (nombres de archivo
    con símbolos comunes rechazados por una lista blanca muy estricta, y un cuerpo con la forma
    anterior a GridFS sin aviso claro de recargar la página) y se corrigieron ambas.
  - **Etapa 2 y Parte B/C del equipo:** asteriscos y ejemplos por campo (más tarde revertido, ver
    abajo), vista previa real de archivos antes de aprobar/rechazar, contador/búsqueda/orden/
    paginación en listas, y una auditoría de UX completa de los 5 perfiles con tabla de hallazgos
    (`docs/REVISION_EXPERIENCIA_USUARIO.md`), que encontró y corrigió DEF-13 a DEF-20 (botones con
    forma de enlace subrayados, falta de paginación, contraste insuficiente en dos lugares,
    etiquetas sin asociar a su campo, placeholder cortado, flecha de un select tapando texto,
    paginador sin espacio).
  - **Incidente de proceso y de datos (importante, documentado en `evidencias/defectos.md`):** se
    detectaron y corrigieron varios servidores de demostración reales sin cerrar (el conteo de la
    bitácora real derivaba) y, en dos rondas, 22 trabajos de prueba de esta misma sesión que habían
    quedado en la base real (`KT-2026-0007` a `0009`, `0018` a `0028`, y luego `0010` a `0017` —
    este último grupo incluía el código que el equipo creía que era un trabajo real). Se
    verificaron 0 huérfanos en Mongo tras borrar ambos grupos. De esto salieron reglas nuevas de
    proceso, adoptadas desde entonces: toda prueba con navegador va al entorno aislado
    (`scripts/entorno-efimero.js`, nuevo), nunca a `npm run demo`; cerrar siempre todos los
    procesos iniciados; ninguna acción irreversible sin una orden explícita en el mismo mensaje.
  - **Funcionalidad 3 — cierre de sesión por inactividad:** antes solo existía un temporizador en
    el cliente que avisaba pero no cerraba nada en el servidor. Ahora `sesion.ultima_actividad` se
    actualiza en cada solicitud autenticada real (nunca al renovar el token) y el servidor revoca
    la sesión sola a los 30 minutos sin actividad real.
  - **Funcionalidad 4 — restablecimiento de contraseña:** como no hay correo en este prototipo,
    Administración genera un enlace de un solo uso desde "Usuarios"; quien lo recibe lo usa sin
    sesión para crear una contraseña nueva. El equipo preguntó qué pasa si Administración misma
    pierde el acceso: documentado y propuesto (script de emergencia, solo en el servidor, sin
    implementar) en `docs/CAMBIOS_RESPECTO_AL_DISENO.md`.
  - **Funcionalidad 5 — MFA por TOTP:** activación en dos pasos con código QR (secreto estable
    mientras no se confirme ni se cancele), segundo paso real al ingresar, desactivación propia
    (con contraseña) o por Administración (sin ella, para quien perdió el teléfono). Verificado
    contra los 18 vectores oficiales del RFC 6238 y contra dos implementaciones independientes
    (66/66 coinciden); confirmado además por el equipo con un teléfono real.
  - **Revisión de textos y formularios:** inventario completo de mensajes visibles al usuario
    (`docs/TEXTOS_DE_LA_APLICACION.md`, pendiente de que el equipo lo revise); se quitó el
    asterisco de "obligatorio" de toda la aplicación (no todo el mundo conoce esa convención) a
    favor de marcar solo lo opcional y mostrar un mensaje junto al campo cuando falta uno
    obligatorio; se corrigió un defecto real de espaciado (DEF-21, títulos pegados a la sección
    anterior) encontrado en el barrido a 390 px.
- **Commits generados (rama `feature/funcionalidad-completa`, sin push):** `ceecb11`, `bd64a6c`,
  `d56e017`, `10f2907`, `e9a5792`, `6ce5907`, `d6f8d8d`, `7a6f7b7`, `f551347`, `a57d4fe`, `598de31`,
  `4c8df44`, `b8b30c7`, `2719259`, `2ad6302`, `08e5c4f`, `6d2599b`, `6368be0`, `5137151`, `54e2464`,
  `b17602b` (20 commits; el mensaje de cada uno describe su propio cambio en detalle).
- **Decisiones tomadas:**
  - MFA, por ahora, solo para Administración y Producción (los roles con las acciones más
    sensibles), y de forma opcional, no obligatoria — discrepancia reportada si el Informe 2 la
    exige obligatoria; propuesta sin implementar.
  - El secreto TOTP se guarda en claro (no cifrado): hace falta poder recalcular el código, no solo
    compararlo; la protección es el acceso a la base, igual que la contraseña.
  - Ningún script de recuperación de emergencia (contraseña o MFA de Administración) se implementó
    todavía: queda documentado como propuesta, a la espera de confirmación del equipo.
- **Pendiente para la próxima sesión:**
  - Terminar la Funcionalidad 6 (matriz HU-pantalla-endpoint) — en curso al cerrar esta entrada.
  - Decidir si se implementa el script de recuperación de emergencia de Administración
    (`docs/CAMBIOS_RESPECTO_AL_DISENO.md`, Fase 1 punto 1) y si se exige el MFA en vez de dejarlo
    opcional.
  - Revisar y aprobar (o ajustar) `docs/TEXTOS_DE_LA_APLICACION.md` antes de aplicar los cambios de
    texto propuestos.
  - Conseguir el correo real de Malia Cabrera para agregar su línea de coautoría a los commits.
  - Fase 2 (rediseño con la paleta de Kotoduo): repetir la medición de contraste con herramienta y
    el recorrido de celular una vez aplicada la nueva paleta (ver memoria del equipo).

## 14 y 15-11-2026 — Fase 0: bases de datos reales y entorno reproducible

- **Participantes:** Catalina Quezada, Genesis Quezada.
- **Objetivo:** pasar de PGlite (PostgreSQL embebido) y MongoDB sin autenticación a motores
  reales, con roles de mínimo privilegio, pruebas automáticas contra esos motores reales, y la
  documentación y evidencias correspondientes (Fase 0 de `PROMPTS_FASES.md`).
- **Qué se hizo:**
  - Se instaló `pg` y se quitó `@electric-sql/pglite`. Se reescribió `src/db/postgres.js` con un
    `Pool` real, manteniendo la misma interfaz que usaban los servicios.
  - Se creó `scripts/db/crear-base-postgres.js`: pide la contraseña del superusuario `postgres`
    por consola oculta (nunca por chat), crea la base `sst_kotoduo` y los roles `sst_propietario`,
    `sst_app` y `sst_pruebas` con privilegios mínimos. `scripts/db/reiniciar-base-postgres.js`
    permite reiniciar todo en desarrollo.
  - Se creó `scripts/db/mongo-iniciar.js` y `scripts/db/mongo-crear-usuarios.js`: MongoDB pasa a
    correr con `--auth`, con las cuentas `sst_admin`, `sst_app` y `sst_pruebas`.
  - Se reescribió `tests/contexto.js` para crear y destruir una base PostgreSQL real y temporal
    por cada suite de pruebas (antes usaba PGlite en memoria).
  - Se creó `scripts/verificar-entorno.js` (`npm run verificar`): confirma versiones, conexión con
    el rol de aplicación, mínimo privilegio y un ciclo real de escritura/lectura/limpieza.
  - Se adaptó `rendimiento/evidenciaBases.js` (ya corría contra el nuevo `tests/contexto.js` sin
    cambios de código) y se creó `rendimiento/indices.js` (comparación con y sin índices, con 5000
    trabajos sintéticos).
  - Se agregaron las pruebas CP-47 y CP-48 (`tests/integracion/baseRelacional.test.js`) y se
    amplió CP-31 para cubrir partes de `src/db/postgres.js` que habían quedado sin probar.
  - Se escribió `docs/VER_LAS_BASES_DE_DATOS.md` (cómo conectarse con pgAdmin 4 y MongoDB Compass)
    y `docs/CAMBIOS_RESPECTO_AL_DISENO.md` (motor de base de datos, variables de entorno, roles,
    privilegios mínimos, por qué cambió la cobertura de pruebas).
  - Se encontraron y corrigieron 4 defectos reales durante la propia preparación del entorno
    (`evidencias/defectos.md`, DEF-01 a DEF-04): un falso positivo al detectar si MongoDB ya tenía
    usuarios, el orden de creación de esos usuarios, que `readWriteAnyDatabase` no incluye
    `dropDatabase`, y que las pruebas no cargaban `.env`.
- **Commits generados (rama `feature/bases-reales`, sin push):**
  1. `6388e89` — Adapta la conexión a PostgreSQL real y la configuración del entorno.
  2. `7568cfa` — Agrega los scripts de preparación de PostgreSQL y MongoDB reales.
  3. `9ceebbc` — Agrega pruebas y evidencias de la migración a bases de datos reales.
  4. (este commit) — Documentación.
  Más un commit previo (`257a9a3`) de la sesión anterior, con `CLAUDE.md` y el logo.
- **Decisiones tomadas:**
  - Tres roles de PostgreSQL en vez de uno (`sst_propietario`, `sst_app`, `sst_pruebas`), para que
    la contraseña del superusuario `postgres` se use una sola vez y nunca se guarde en ningún
    archivo del proyecto.
  - `sst_pruebas` de MongoDB necesita `readWriteAnyDatabase` **y** `dbAdminAnyDatabase` (no solo
    el primero), porque `dropDatabase` pertenece al segundo.
  - El logo completo de Kotoduo solo se usa sobre fondo oscuro; sobre fondo claro, solo el
    emblema (se pedirá a Kotoduo una versión con texto oscuro para fondos claros).
- **Pendiente para la próxima sesión:**
  - Pedir a Kotoduo una versión del logo con el texto en color oscuro, para usar sobre fondos
    claros (hoy solo se usa el logo completo sobre fondo oscuro).
  - Transcribir los incidentes INC-01 a INC-05 del Informe 2 a `evidencias/defectos.md` (esta
    sesión no tenía ese informe cargado para copiarlos).
  - Catalina debe hacer el `push` de la rama `feature/bases-reales` desde su propia cuenta, y
    alguna integrante distinta de quien programó debe revisar la solicitud de incorporación.
  - Seguir con la Fase 1 (completar la funcionalidad: materiales, archivos de diseño reales, MFA,
    restablecimiento de contraseña, cierre por inactividad) cuando el equipo decida continuar.

## Sesión del 02-12-2026 — Respaldo, restauración y plan de mantención

- **Integrantes participantes:** Catalina Quezada, Génesis Quezada y Malia Cabrera (según lo indicado en la instrucción de la sesión).
- **Objetivo:** dejar `npm run respaldo` y `npm run respaldo:probar` funcionando, documentar el plan de mantención y dejar documentado el arranque de MongoDB al iniciar sesión.
- **Qué se hizo:**
  - Scripts en `scripts/respaldo/` (pg_dump/pg_restore y mongodump/mongorestore; sin alternativas). Se instaló MongoDB Database Tools con winget.
  - Se ejecutaron de verdad: respaldo de 68 008 bytes (PostgreSQL) y 5 476 918 bytes (MongoDB) en 0,7 s; restauración en bases temporales en 1 382 ms, con coincidencia total y las bases temporales borradas. Evidencia en `evidencias/respaldo_2026-12-02/`.
  - Dos fallos reales quedaron registrados (no borrados): `pg_restore` 18 contra servidor 16 y la pérdida silenciosa de 5 propuestas de MongoDB anteriores a GridFS al restaurar (DEF-58).
  - `docs/PLAN_DE_MANTENCION.md` (tareas 1 y 7 y los indicadores de respaldo actualizados con valores medidos) y secciones nuevas en el README.
- **Decisiones tomadas:** se usan las herramientas de PostgreSQL de la misma versión mayor que el servidor; `mongorestore` va con `--bypassDocumentValidation` para que el respaldo vuelva idéntico.
- **Pendientes:**
  - La tarea programada «SST Kotoduo - MongoDB» (`/sc onlogon`) no se pudo crear sin permisos de administrador; el comando quedó documentado en el README y hay que ejecutarlo desde una terminal de administrador.
  - La programación diaria automática del respaldo todavía no existe (hoy se ejecuta a mano).
  - Decidir qué hacer con las 5 propuestas de diseño anteriores a GridFS, que no tienen archivo.
  - Catalina debe hacer el `push` y otra integrante revisar el Pull Request.

## Sesión del 05 y 06-12-2026 — Revisión de UX por perfil ("PROMPT 4")

- **Integrantes participantes:** no se indicó en la instrucción de esta sesión; no se preguntó
  porque el "PROMPT 4" pedía trabajar de principio a fin sin pausas, pero por eso **no se agregó
  ninguna línea `Co-authored-by` de una persona** a los commits de esta sesión (solo la atribución
  de Claude Code) — queda pendiente que el equipo confirme quién participó y sus correos exactos
  para completar la autoría antes de cualquier entrega o `push`.
- **Objetivo:** revisar la experiencia de uso de cada perfil (Vendedor, Diseño, Producción,
  Operario, Administración) contra lo ya documentado (HU/CP existentes), sin inventar requisitos
  nuevos, y corregir lo que la revisión encontrara como mejora de usabilidad.
- **Qué se hizo (ver detalle completo en `docs/CAMBIOS_RESPECTO_AL_DISENO.md`, Fase 4):**
  - **Fase 0:** capturas reales contra la URL pública (`scripts/ux-capturas-fase0.js`, 36 imágenes
    en `evidencias/ux_2026-12-05/antes/`) y hallazgos documentados en
    `evidencias/ux_2026-12-05/HALLAZGOS_UX.md`, con un plan de Fases A/B/C por prioridad.
  - **Fase A (alta prioridad):** grilla pareja en Ingreso; "Tomar solicitud" navega directo al
    formulario de enviar propuesta; buscador y contadores en Bandeja de diseño; Materiales
    reubicado y resaltado tras aprobar; pestaña "Decididas" en Aprobaciones; buscador y rango de
    fecha en Mis solicitudes; buscador en Panel general (y DEF-61: la descripción nunca se
    devolvía); buscador y filtros en Usuarios; filtros y paginación en Bitácora.
  - **Fase B (media prioridad):** auditoría interactiva real de foco de teclado
    (`scripts/ux-foco-teclado-fase-b.js`, 6/7 OK — la única "FALLA" es un comportamiento nativo de
    Chromium en `<input type="date">`, no un defecto de la app) y atajos entre pantallas
    relacionadas (enlace al detalle del trabajo desde "Decidir propuesta"; enlace al trabajo desde
    cada evento de Bitácora/Novedades).
  - **Fase C (baja prioridad):** casilla "Solo atrasados" en "Mis actividades" (Operario).
  - Cada fase se desplegó a AWS (`git archive HEAD` por SSH, reinicio de `sst-kotoduo`) y se
    reverificó con `scripts/verificacion-qa-funcional-aws.js` contra la URL pública real: 53/53 dos
    veces (Fase A, la segunda tras agregar paginación a Bitácora) y 53/53 (Fase B); al cerrar la
    Fase C se amplió el script con dos comprobaciones nuevas para "Solo atrasados" y quedó en
    55/55. Datos `[QA]` limpiados después de cada verificación, conteo 0 confirmado cada vez.
  - Capturas "después" contra la URL pública ya con las tres fases desplegadas
    (`evidencias/ux_2026-12-05/despues/`, 36 imágenes), para comparar contra `antes/`.
  - `npm run lint` (0 avisos) y `npm run pruebas` (133/133 pruebas, 24 suites, cobertura de líneas
    98,17 %) en verde antes de cada despliegue.
  - Durante la sesión se investigó una corrida de pruebas que pareció "colgarse" ~18 minutos; se
    confirmó que Jest sí había terminado sus 132 pruebas reales en 87 s, pero el `afterAll` de un
    archivo de prueba falló al intentar `DROP DATABASE ... WITH (FORCE)` (dejó una base huérfana y
    un handle asíncrono pendiente); se limpió la base huérfana y una corrida inmediata quedó en
    verde sin ningún cambio de código — se concluyó que fue una contención transitoria de recursos
    (muchas operaciones SSH/Playwright/despliegue corriendo a la vez en esa sesión), no un defecto
    reproducible.
- **Commits generados (rama `feature/funcionalidad-completa`, sin `push`):** `9a11d65`, `2288dcc`,
  `8453b58`, `16341ab`, `ef75257`, `5713460`, `08669a9`, `2b1a1f8` (DEF-61), `cc41691`, `515feaf`,
  `935fbcc`, `34323e0`, `f47af37`, `8377c1e`, `e923336`, `d50be9f`, `f6bcd65`, `4b34a85`, y los
  commits de documentación de cierre de esta misma sesión.
- **Decisiones tomadas:**
  - Ningún punto de esta revisión se trató como HU/RF nueva: todo lo que no correspondía a un
    requisito ya documentado quedó etiquetado "mejora de usabilidad" (ver matriz actualizada en
    `docs/MATRIZ_HU_PANTALLA_ENDPOINT.md`).
  - La casilla "Solo atrasados" se implementó como una condición SQL exacta
    (`fecha_compromiso < CURRENT_DATE`), no como una aproximación de `estaAtrasado()`: se verificó
    que, para las filas que esta consulta puede devolver (todas `EN_PRODUCCION`), ambas reglas son
    equivalentes.
  - La paginación de Bitácora (`{ total, items }` en vez de un arreglo simple) se agregó en la
    misma Fase A, no se dejó pendiente, porque ya estaba en el plan original de `HALLAZGOS_UX.md`.
- **Pendientes para la próxima sesión:**
  - Confirmar quiénes participaron en esta sesión y sus correos exactos, para completar la autoría
    de estos commits con `Co-authored-by` antes de cualquier Pull Request.
  - Catalina debe hacer el `push` de la rama y otra integrante distinta de quien programó debe
    revisar la solicitud de incorporación.
  - La tarea adicional que pidió la usuaria sobre dos formas de mostrar las bases de datos en vivo
    (terminal en el navegador vía SSH y túneles locales con interfaz gráfica) quedó explícitamente
    para después de cerrar por completo este "PROMPT 4"; no se empezó en esta sesión.

## Sesión del 06-12-2026 — Bases de datos en vivo para la presentación y corrección del teardown de pruebas

- **Integrantes participantes:** no se indicó en la instrucción de esta sesión; no se agregó
  ninguna línea `Co-authored-by` de una persona a los commits (solo la atribución de Claude Code).
- **Objetivo:** dos formas de mostrar las bases reales (RDS y MongoDB propio) funcionando durante
  la demostración, corregir de raíz un cuelgue repetido del teardown de pruebas (42 min y 18 min
  reales, ya no se trató como transitorio) y revisar en busca de secretos todo lo que se subiría
  antes de cualquier `push`.
- **Qué se hizo:**
  - **Forma A** (`infra/aws/sql.sh`, `mongo.sh`, `docs/CONSULTAS_SQL_PRESENTACION.sql`): terminal en
    el navegador, directo en el servidor, con los roles de mínimo privilegio ya existentes. La
    consulta de llaves foráneas se reescribió contra `pg_constraint`/`pg_class`/`pg_attribute`
    porque `information_schema.constraint_column_usage` devolvía 0 filas para `sst_app` (la vista
    solo es visible para el dueño del esquema, no para quien solo tiene privilegio de lectura).
  - **Forma B** (`infra/aws/tunel-rds.ps1`, `tunel-mongo.ps1`): túneles SSH locales para un cliente
    gráfico (pgAdmin, Compass), probados de verdad con TLS verificado
    (`PGHOSTADDR`/`PGHOST` separados para que `verify-full` compare contra el nombre real de RDS,
    no contra `127.0.0.1`).
  - **Corrección del teardown de pruebas (causa raíz, no un parche):** sin tiempo límite en las
    conexiones administrativas de `pg`, sin cortar sesiones (`pg_terminate_backend`) antes de
    `DROP DATABASE`, y con la limpieza de PostgreSQL y MongoDB corriendo en secuencia, un solo paso
    que se colgaba bloqueaba el resto de la corrida para siempre. Se agregaron
    `connectionTimeoutMillis`/`query_timeout`, `pg_terminate_backend` explícito antes del `DROP`, y
    un límite duro de 15 s por rama de limpieza, corriendo en paralelo (`Promise.allSettled`), en
    `tests/contexto.js` y en el `afterAll` propio de `tests/integracion/baseRelacional.test.js`.
  - **Búsqueda de secretos** en la diferencia contra `origin/feature/funcionalidad-completa`: sin
    gitleaks instalado, se usó una búsqueda de patrones (claves AWS, URIs con usuario y contraseña,
    el secreto de origen, archivos `.pem`, valores de `.env`); no se encontró nada. Sin `push`.
- **Commits generados (sin `push`):** `8f2f460` (corrección del teardown), `7ceadd1` (Forma A/B).
- **Pendientes:** seguía sin confirmarse quiénes participaron en las sesiones de este "PROMPT 4" en
  adelante, para completar `Co-authored-by` antes de cualquier Pull Request; sigue pendiente que
  Catalina haga el `push`.

## Sesión del 06-12-2026 — Arreglo del ingreso con modo demostración y administración del sistema por consola

- **Integrantes participantes:** no se indicó en la instrucción de esta sesión; no se agregó
  ninguna línea `Co-authored-by` de una persona a los commits (solo la atribución de Claude Code) —
  sigue pendiente que el equipo confirme quién participó y sus correos exactos.
- **Objetivo:** corregir el desborde de los botones de demostración en la pantalla de ingreso
  (reportado por el equipo contra la URL pública) y documentar un camino propio, seguro y probado
  para crear el primer administrador de una instalación real (hoy el único camino era el sembrado
  de demostración), ya que la comisión evaluadora puede preguntar si el sistema tiene su propio
  administrador.
- **PARTE 1 — Ingreso:** la grilla de 3 columnas con `1fr` dejaba crecer una celda más allá de su
  cupo con una palabra que no podía partirse ("Sublimación"), empujando la tercera columna fuera de
  la tarjeta (defecto real visto en la URL pública). Corregido con `minmax(0, 1fr)` + `min-width: 0`
  + `overflow-wrap: anywhere` + `hyphens: auto` (para que "Administración", la única etiqueta que
  sigue partiéndose en dos líneas a 3 columnas, lo haga en un punto de sílaba legible, no a mitad de
  letra), etiquetas cortas con el nombre completo en `aria-label`/`title`, y el aviso de modo
  demostración con el estilo de advertencia del sistema (fondo y borde ámbar, ícono "!"). De paso se
  encontró y corrigió un defecto preexistente, no relacionado con la demostración: por debajo de
  759px, `align-items: flex-start` dejaba a `main#app` con un ancho "shrink-to-fit" que a 344px
  resultaba unos px mayor que el viewport, con desplazamiento horizontal en toda la página. Prueba
  automática nueva (`scripts/ux-ingreso-sin-desborde.js`) a 1280/1024/768/390/344 px, con y sin modo
  demostración; capturas revisadas una por una en `evidencias/ux_2026-12-06/login/`.
- **PARTE 2 — Administración por consola:** `npm run admin:crear -- --correo <correo> --nombre
  <nombre>` (cuenta ADMINISTRADOR/Administración sin contraseña, con un enlace de primer acceso de
  un solo uso impreso solo en la terminal, idempotente, evento `CUENTA_CREADA_POR_CONSOLA`) y
  `npm run admin:enlace -- --correo <correo>` (recuperación de acceso, evento
  `ENLACE_GENERADO_POR_CONSOLA`). Ninguno de los dos tiene endpoint web. `servicioUsuarios.crear()`
  gana un parámetro opcional (`tipoEventoPrimerAcceso`) y, sin sesión que actúe, atribuye el enlace
  a la propia cuenta nueva (`creado_por` es `NOT NULL` y FK a `usuario`): no cambia nada para los
  llamados existentes. Documentado en `docs/ADMINISTRACION_DEL_SISTEMA.md` (nuevo) y referenciado
  desde `README.md`, `docs/DESPLIEGUE_AWS.md`, `docs/PLAN_DE_MANTENCION.md` (recuperación de acceso
  y tarea semestral nueva de comprobar `admin:enlace`) y `docs/VULNERABILIDADES_CONOCIDAS.md` (el
  modo demostración sigue siendo el único camino de cuentas con contraseñas conocidas por el
  equipo). Pruebas de integración nuevas (`tests/integracion/adminConsola.test.js`) ejecutan los dos
  scripts como procesos reales contra la base temporal de pruebas.
- **Verificación en el servidor real:** desplegado con `git archive HEAD` por SSH y reinicio de
  `sst-kotoduo`. Se creó con `admin:crear` la cuenta desechable `qa-admin-prueba@kotoduo.test`; su
  enlace de primer acceso (nunca impreso ni guardado en el repositorio) se usó con Playwright para
  fijar la contraseña; se confirmó que ve Panel general, Bitácora y Usuarios, y que puede crear una
  cuenta; se comprobó también `admin:enlace` sobre esa misma cuenta; se desactivó con la cuenta de
  demostración de Administración (una cuenta no puede desactivarse a sí misma). Se repitió la
  prueba de no desborde del ingreso contra la URL pública real (5/5 anchos en verde,
  `evidencias/ux_2026-12-06/login-aws/`).
  - Dos defectos encontrados y corregidos durante esta verificación en vivo (no en el ambiente
    local, que no los mostraba): `scripts/db/limpiar-datos-qa.js` fallaba con una violación de
    llave foránea al borrar dos cuentas `[QA]` donde una era `creado_por` del enlace de la otra
    (agregado un `DELETE` explícito de `restablecimiento_contrasena` por `creado_por` antes de
    borrar los usuarios); y `scripts/ux-ingreso-sin-desborde.js` daba un falso "modo demostración
    apagado" contra la URL pública por la latencia real de red (agregada una espera de hasta 5 s).
  - Datos `[QA]` limpiados al final con `scripts/db/limpiar-datos-qa.js`: conteo 0 confirmado en las
    cinco categorías. Modo demostración confirmado encendido al cerrar (`GET /api/demo/cuentas`
    responde 200).
  - `npm run lint` (0 avisos) y `npm run pruebas` (137/137, 25 suites, cobertura de líneas 95,1 %
    statements / 98,17 % líneas) en verde antes de cada despliegue.
- **Commits generados (rama `feature/funcionalidad-completa`, sin `push`):** `203319c` (PARTE 1),
  `611f421` (PARTE 2), `b61cd15` (correcciones halladas en la verificación en vivo).
- **Pendientes para la próxima sesión:**
  - Confirmar quiénes participaron en esta sesión y sus correos exactos, para completar la autoría
    de todos los commits de este "PROMPT 4" en adelante con `Co-authored-by` antes de cualquier
    Pull Request.
  - Catalina debe hacer el `push` de la rama y otra integrante distinta de quien programó debe
    revisar la solicitud de incorporación.
