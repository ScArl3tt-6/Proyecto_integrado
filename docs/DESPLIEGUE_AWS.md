# Despliegue en AWS — SST Kotoduo

Para la presentación del 11-12-2026. Cuenta AWS Academy (Learner Lab, sin roles IAM propios),
región **us-east-1**. Todo lo creado queda etiquetado `Proyecto=sst-kotoduo` (ver
`infra/aws/RECURSOS.md` para la lista completa, sin secretos).

## 1. Arquitectura

```mermaid
flowchart LR
    Usuario[Navegador] -->|HTTPS, X-Origin-Verify| APIGW[API Gateway HTTP API<br/>límite de tasa]
    APIGW -->|HTTP, con el mismo encabezado| Nginx[Nginx<br/>EC2 sst-kotoduo-backend<br/>80 → 127.0.0.1:3000]
    Nginx --> Node[Node.js 24 / Express 5<br/>127.0.0.1:3000<br/>systemd: sst-kotoduo.service]
    Node -->|TLS, verify-full| RDS[(RDS PostgreSQL 16<br/>sst-kotoduo-db, privada)]
    Node --> Mongo[(MongoDB 8 propio<br/>127.0.0.1:27027, con --auth<br/>systemd: mongodb-sst.service)]
    Timer[systemd timers<br/>respaldo diario / prueba mensual] -->|pg_dump + mongodump| S3[(S3 sst-kotoduo-respaldos-7x4k2<br/>privado, versionado)]
    Timer -.->|aws s3 cp, rol de la instancia| S3
```

API Gateway (HTTP API, creada a mano en la consola) ya existe: `sst-kotoduo-api`, ID `vpqia3l9di`,
etapa `$default`, URL pública `https://vpqia3l9di.execute-api.us-east-1.amazonaws.com`. Límite de
tasa 20 solicitudes/segundo con ampliación (burst) de 40. La integración agrega ella misma el
encabezado secreto `X-Origin-Verify` hacia Nginx (el cliente nunca lo envía ni lo conoce); por eso
`SST_URL_BASE` del servidor apunta a esta URL. La IP elástica de la EC2 sigue respondiendo en el
puerto 80 (necesario para que API Gateway le hable), pero solo a quien tenga el encabezado correcto
(403 sin él) — verificado en el Paso 6 contra la IP directa, sin pasar por API Gateway.

## 2. Recursos

Ver `infra/aws/RECURSOS.md` (IDs, nombres, región; sin secretos). Resumen:

- API Gateway HTTP API `sst-kotoduo-api` (`vpqia3l9di`), etapa `$default`, límite de tasa 20/s (ampliación 40).
- EC2 `sst-kotoduo-backend` (`i-02b5d0912dff0f097`), Ubuntu 24.04, **t3.small**, IP elástica `18.211.57.43`.
- RDS PostgreSQL 16.16 `sst-kotoduo-db` (privada, cifrada, un solo AZ).
- S3 `sst-kotoduo-respaldos-7x4k2` (privado, versionado).
- MongoDB 8 propio dentro de la EC2 (no es un recurso de AWS aparte).

## 3. Decisiones y por qué

| Decisión | Por qué |
|---|---|
| **t3.small, no t3.micro.** | MongoDB (con `--auth`) y Node.js juntos necesitan más de 1 GiB de RAM; t3.micro (1 GiB) no alcanza de forma estable. t3.small tiene 2 GiB. Costo aproximado: unos **US$ 15/mes** on-demand (o unos **US$ 0,02/hora**, ~US$ 0,5/día si solo se enciende para la demostración), más la RDS `db.t4g.micro`/`db.t3.micro` (unos US$ 12/mes) y S3 (céntimos). En Free Tier (cuenta nueva) la RDS puede salir gratis; en Learner Lab se paga con los créditos del laboratorio, no con una tarjeta. |
| **Límite de archivo: 15 MB → 9 MB en AWS (`SST_ARCHIVO_MAX_MB`).** | API Gateway HTTP API rechaza cuerpos de más de 10 MB; con la codificación base64 (+33 %) y margen, 9 MB de archivo real es el máximo seguro. Configurable con una variable de entorno, no un cambio de código (ver `src/dominio/archivosDiseno.js`, `src/modulos/catalogos/servicioCatalogos.js`, `web/js/pantallas/diseno.js`). |
| **MongoDB autogestionado en la misma EC2, no Atlas/DocumentDB.** | El proyecto ya usa GridFS tal cual; migrar a un servicio gestionado implicaba más tiempo del que queda antes del 11-12-2026. Ver sección 5 (mejora futura). |
| **Sin NAT Gateway, sin Multi-AZ.** | Cobran de más y esta es una demostración de corta duración, no un ambiente productivo real. La EC2 tiene IP elástica propia (no necesita NAT); la RDS es privada pero de un solo AZ. |
| **Secretos en `/etc/sst-kotoduo/.env` (600, dueño `sst`), no en Parameter Store.** | La cuenta Academy no permite crear roles IAM nuevos para que la EC2 lea Parameter Store con permisos propios; el archivo local con permisos restringidos es la alternativa que describe la guía del docente. |
| **`SST_TRUST_PROXY` configurable, apagado por defecto.** | Nginx y (después) API Gateway agregan `X-Forwarded-For`; sin confiar expresamente en el proxy, cualquiera podría falsear su IP y saltarse el límite de intentos. En desarrollo local, sin proxy, queda apagado. |
| **`X-Origin-Verify` en Nginx.** | Evita que alguien le pegue directo a la IP de la EC2 saltándose API Gateway (y su límite de tasa). El secreto se genera en el servidor, nunca se imprime ni se sube al repositorio; API Gateway lo agrega solo en su integración hacia Nginx, el cliente público nunca lo ve. |
| **`X-Forwarded-Proto` fijo en "https" en Nginx (no `$scheme`).** | API Gateway (HTTP API, integración a un backend HTTP público) no reenvía su propio `X-Forwarded-Proto` hacia la integración; `$scheme` reflejaría la conexión API Gateway→Nginx, que es HTTP, y dejaría `req.secure` siempre en `false` (rompiendo la cookie `Secure`) aunque el cliente real haya entrado por HTTPS. Es seguro fijarlo porque esa línea solo se alcanza después de pasar el `X-Origin-Verify` (si no, ya respondió 403 antes). |

## 4. Cómo conectarse y reiniciar servicios

```bash
ssh -i sst-kotoduo-key.pem ubuntu@18.211.57.43

# Estado
sudo systemctl status sst-kotoduo mongodb-sst nginx

# Reiniciar la aplicación (por ejemplo, tras cambiar /etc/sst-kotoduo/.env)
sudo systemctl restart sst-kotoduo

# Reiniciar MongoDB propio
sudo systemctl restart mongodb-sst

# Ver registros de la aplicación
sudo journalctl -u sst-kotoduo -n 100 --no-pager
```

Desplegar un cambio de código nuevo (desde Windows, en la raíz del repositorio):

```powershell
.\infra\aws\desplegar-codigo.ps1
ssh -i $env:USERPROFILE\Downloads\sst-kotoduo-key.pem ubuntu@18.211.57.43 "sudo systemctl restart sst-kotoduo"
```

## 5. Límites conocidos y mejoras futuras (no se hacen ahora)

- **Límite de 9 MB por archivo** (API Gateway HTTP): documentado arriba; mensaje visible en la pantalla de "Enviar propuesta" cuando corresponde.
- **GridFS en vez de S3 para los PDF de diseño.** Hoy los archivos de diseño viven en GridFS (MongoDB), igual que en desarrollo local. Migrarlos a S3 (con MongoDB solo guardando la referencia) evitaría que el tamaño de los PDF presione la RAM de la instancia y simplificaría el respaldo, pero implica cambiar `src/dominio/archivosDiseno.js`, `src/modulos/disenos/servicioDisenos.js` y las pruebas que comparan el archivo byte a byte — fuera de alcance antes del 11-12-2026. Queda para una sesión futura.
- **MongoDB autogestionado, una sola EC2, RDS de un solo AZ, sin WAF.** Riesgos estructurales aceptados para esta demostración; ver `docs/VULNERABILIDADES_CONOCIDAS.md`.

## 6. Estado al cierre de esta sesión (05-12-2026)

Completo, con HTTPS real delante: la base `sst_kotoduo` y los roles de aplicación en RDS
(`sst_app`, `sst_propietario`, `sst_pruebas`) se crearon con `infra/aws/configurar-bases.sh`, con
TLS obligatorio (`sslmode=verify-full`, confirmado en TLS 1.3). `sst-kotoduo.service` está
**activo**. Los timers `respaldo-diario.timer` / `respaldo-prueba.timer` están **habilitados** y se
probaron manualmente con éxito contra RDS/S3/MongoDB reales (ver
`evidencias/aws_2026-12-04/respaldo_servidor_real.txt`).

API Gateway (`sst-kotoduo-api`, `vpqia3l9di`) ya existe; `SST_URL_BASE` del servidor apunta a su URL
pública HTTPS. El Paso 6 (verificación de extremo a extremo con Playwright) se repitió contra esa
URL, sin agregar el encabezado `X-Origin-Verify` a mano (lo agrega la propia integración de API
Gateway): 11/11 comprobaciones en verde, incluida una nueva — la cookie de sesión queda `Secure`
(evidencia en `evidencias/aws_2026-12-05/`). El modo demostración se encendió solo para la duración
de la prueba (botones por rol visibles, rellenan correo/contraseña y permiten entrar — captura
`08-demo-botones-rellenan.png`) y se apagó al terminar (`SST_MODO_DEMO=0`,
`/api/demo/cuentas` responde 404 de nuevo).

Un defecto real más, encontrado y corregido al repetir el Paso 6 contra HTTPS: Nginx fijaba
`X-Forwarded-Proto` con `$scheme` (la conexión API Gateway → Nginx, que es HTTP), así que
`req.secure` daba siempre `false` y la cookie de sesión nunca quedaba `Secure` aunque el cliente
real entrara por HTTPS (`infra/aws/nginx-configurar.sh`); se corrigió fijándolo en `"https"`, seguro
porque esa línea solo se alcanza tras pasar el `X-Origin-Verify`. Este se suma a los dos defectos de
la sesión anterior (CSP `upgrade-insecure-requests` y la cookie `Secure` atada antes a
`NODE_ENV=production`): los tres solo se notaban probando con un navegador real, no con `curl` ni
con las pruebas automáticas en memoria. Ver `docs/BITACORA_DE_SESIONES.md` para el detalle completo.

## 7. Modo demostración encendido para la presentación (05-12-2026)

A diferencia de la prueba puntual del Paso 6 (encendida y apagada en la misma verificación, punto
6), esta vez el modo demostración se dejó **encendido temporalmente** desde el 05-12-2026 en
adelante, para que el equipo pueda ensayar la presentación en los días previos sin depender de
recordar contraseñas. Se verificó contra la URL pública real con Playwright (los 5 botones de
perfil autocompletan correo y contraseña, inician sesión sin errores de consola;
`evidencias/aws_2026-12-05_paso1_paso2/`). **Apagar con `infra/aws/demo-apagar.sh` el mismo día de
la presentación** (viernes 11-12-2026), para que `/api/demo/cuentas` vuelva a responder 404 antes
de que el público tenga la URL.

## 8. Espera progresiva, enlaces de Administración (con DEF-60) y revisión funcional completa (05-12-2026)

Junto con el modo demostración se desplegó a la RDS/EC2 real la espera progresiva por intentos
fallidos (DEF-59, reemplaza el bloqueo fijo de 5 intentos/15 min — ver
`docs/VULNERABILIDADES_CONOCIDAS.md` y `evidencias/defectos.md`).

Al verificar los enlaces que genera Administración (Paso 2) contra el servidor real apareció un
defecto nuevo (DEF-60): crear una cuenta devolvía `500` porque `sst_app` nunca tuvo permisos sobre
`restablecimiento_contrasena` en la base real (un olvido de la Fase 1 que las pruebas automáticas,
al correr con el rol dueño del esquema, no podían detectar). Corregido con una migración aplicada a
la RDS real (`npm run db:corregir-permisos-restablecimiento`) y con `npm run verificar` ampliado
para comprobar los privilegios reales de `sst_app` por tabla, no solo las columnas. Repetido el
Paso 2 completo contra la URL pública: 31/31 comprobaciones en OK
(`evidencias/aws_2026-12-05_paso1_paso2/`).

Con eso resuelto, se hizo una revisión funcional exhaustiva (Paso 4) de las 10 pantallas en los 5
perfiles, los límites de permisos entre roles y la vista móvil (390/344 px), contra la URL pública
real: 53/53 comprobaciones en OK, sin defectos nuevos en la aplicación
(`scripts/verificacion-qa-funcional-aws.js`, `evidencias/qa_funcional_2026-12-05/`). Todo trabajo
de prueba quedó marcado con el prefijo `[QA] ` y se limpió después con el rol propietario de
PostgreSQL y el usuario administrador de MongoDB (`scripts/db/limpiar-datos-qa.js`,
`infra/aws/limpiar-datos-qa.sh`), confirmado en 0 con conteos; no hizo falta el script de respaldo
(`reiniciar-datos-demo.sh`) porque el aislamiento por prefijo alcanzó. Detalle completo en
`docs/BITACORA_DE_SESIONES.md`, sesión del 05-12-2026.

## 9. Mostrar las bases de datos en vivo durante la presentación (06-12-2026)

Dos formas de mostrar las bases reales (RDS y el MongoDB propio) funcionando, ambas contra los
datos reales en la nube (nunca una copia local). Ninguna de las dos imprime ni muestra la
contraseña de `sst_app` (PostgreSQL) ni de `sst_admin` (MongoDB) en pantalla.

### Forma A (principal): terminal en el navegador, directo en el servidor

Dos scripts quedaron en el servidor, en `/home/ubuntu/` (no en el repositorio: son específicos de
esta EC2 y no tienen sentido fuera de ella), ejecutables solo por `ubuntu` (permisos `700`):

- **`sql.sh`**: abre `psql` contra la RDS real como `sst_app`, con `sslmode=verify-full` (la misma
  verificación completa de certificado que usa la aplicación real, contra
  `/etc/sst-kotoduo/rds-global-bundle.pem`). Lee `SST_PG_URL` y `SST_PG_CA` de
  `/etc/sst-kotoduo/.env` con `sudo` (ese archivo es `600`, dueño `sst`; `ubuntu` tiene sudo sin
  contraseña ya configurado, pero no puede leerlo directo). El paquete de la entidad certificadora
  es público (no es un secreto), pero vive dentro de `/etc/sst-kotoduo/` (carpeta `750`, dueño
  `sst`) y por eso tampoco es legible directo por `ubuntu`; `sql.sh` lo copia una sola vez a
  `~/.sst-rds-ca.pem` la primera vez que se ejecuta.
- **`mongo.sh`**: abre `mongosh` contra el MongoDB propio de la EC2 (127.0.0.1:27027) como
  `sst_admin` (rol `root` sobre `admin`). Lee la contraseña de
  `/opt/sst-kotoduo/.mongo-admin-credenciales.txt` (también `600`, dueño `sst`) con `sudo`.

`docs/CONSULTAS_SQL_PRESENTACION.sql` (nuevo: no existía antes de esta sesión) se copió a
`/home/ubuntu/consultas.sql`, para ejecutarlo con `\i consultas.sql` desde dentro de `psql` (tras
abrir `sql.sh`). Son 12 consultas de solo lectura (ninguna cambia nada en la base real): catálogo
de tablas, roles/áreas normalizados, un trabajo con su join completo, etapas de un trabajo real,
el flujo configurable por tipo de trabajo, trabajos agrupados por estado, atrasados, materiales,
diseños con su decisión, personal por rol/área, índices reales y claves foráneas declaradas.

**Las 12 se ejecutaron contra la RDS real** (no se inventó ningún resultado) y una falló en el
primer intento: la consulta de claves foráneas, escrita con
`information_schema.constraint_column_usage`, devolvía **0 filas** aunque las 18 claves foráneas
sí existen. Causa real, confirmada probando en la base: esa vista de `information_schema` solo
muestra las columnas referenciadas de las tablas que el rol conectado *posee*, no basta con que
pueda leerlas — con `sst_app` (que no es dueño del esquema, `sst_propietario` lo es) queda vacía
sin ningún error. Se corrigió reescribiéndola sobre el catálogo real (`pg_constraint`, `pg_class`,
`pg_attribute`), que no tiene ese filtro: confirmado con las 18 filas completas. Queda así en
`docs/CONSULTAS_SQL_PRESENTACION.sql` (la versión que se copia a `consultas.sql`).

El rango CIDR público del servicio `EC2_INSTANCE_CONNECT` en `us-east-1` (por si se necesita abrir
acceso temporal sin la llave `.pem`, consultado en `https://ip-ranges.amazonaws.com/ip-ranges.json`
el 06-12-2026): **`18.206.107.24/29`**.

### Forma B (con interfaz gráfica): túneles SSH locales

Dos scripts de PowerShell en el repositorio (`infra/aws/`), para usar con un cliente gráfico
(pgAdmin, MongoDB Compass) desde Windows, sin exponer ningún puerto de base de datos a Internet:

- **`infra/aws/tunel-rds.ps1`**: `ssh -L <puerto-local>:<endpoint-RDS>:5432`. Puerto local por
  defecto **5433**, como se pidió; en esta máquina específica ese puerto ya lo usa otra instalación
  local de PostgreSQL (`postgresql-x64-18`), así que la prueba real se hizo con
  `-PuertoLocal 5434` (el script acepta ese parámetro). Antes de usarlo en otra máquina, confirma
  que el puerto por defecto esté libre.
- **`infra/aws/tunel-mongo.ps1`**: `ssh -L 28027:127.0.0.1:27027`. Puerto 28027 confirmado libre.

**Probados de verdad** (no solo revisados): con el túnel de RDS abierto, `psql` conectó como
`sst_app` con TLS verificado (`ssl = t` en `pg_stat_ssl`). La verificación completa del certificado
(`sslmode=verify-full`) exige que el nombre del servidor coincida con el del certificado — y por
túnel uno se conecta a `127.0.0.1`, no al nombre real —, así que para verificación completa de
verdad hace falta separar la dirección de conexión del nombre a verificar: `PGHOSTADDR=127.0.0.1`
(adónde conectarse) junto con `PGHOST=<endpoint real de RDS>` (contra qué nombre verificar el
certificado) y `PGSSLMODE=verify-full`. Con un cliente gráfico que no permite esa separación (como
pgAdmin), la alternativa documentada es `sslmode=verify-ca` (valida igual la entidad certificadora,
sin la coincidencia exacta de nombre). Con el túnel de Mongo abierto, `mongosh` autenticó
correctamente como `sst_admin` contra `127.0.0.1:28027`.

Las credenciales de `sst_app` y `sst_admin` (las contraseñas reales, a diferencia de la Forma A,
porque aquí hace falta escribirlas a mano en el cliente gráfico) quedaron en
`%USERPROFILE%\sst-claves-bases.txt` — **fuera del repositorio**, con los permisos heredados
quitados y acceso explícito solo para la cuenta de Windows de quien lo generó (`icacls
/inheritance:r` + `/grant:r <usuario>:(R,W)`; además de esa cuenta, solo `SYSTEM` y
`Administradores` retienen acceso, como en cualquier archivo de Windows — no se puede quitar eso
sin ser administrador, y tampoco hace falta: ningún otro usuario de la cuenta de Windows tiene
acceso). Ese archivo no se sube a ningún repositorio ni se comparte.

## 10. Administración del sistema por consola (06-12-2026)

El sistema no trae ninguna cuenta ni contraseña por defecto (a diferencia del administrador por
defecto de otros frameworks). Para crear el primer administrador de una instalación real, o
recuperar el acceso si se pierde, en el servidor (como el usuario `sst`, con acceso a
`/etc/sst-kotoduo/.env`):

```
cd /opt/sst-kotoduo
npm run admin:crear -- --correo alguien@kotoduo.cl --nombre "Nombre Apellido"
npm run admin:enlace -- --correo alguien@kotoduo.cl   # recuperación si se pierde el acceso
```

Ambos comandos leen `/etc/sst-kotoduo/.env` igual que el resto de los scripts de `scripts/db/`:
`/opt/sst-kotoduo/.env` es un symlink hacia ese archivo (ver sección 3), así que `cargarEnv()` (el
mismo mecanismo que usa `scripts/db/limpiar-datos-qa.js`) lo sigue sin ningún código especial para
Linux. El enlace de un solo uso que entregan se imprime **solo en esa terminal SSH**, nunca en un
archivo ni en la Bitácora. No existe ningún endpoint web para ninguno de los dos: exigen el mismo
nivel de acceso que ya hace falta para leer ese archivo. Detalle completo, qué puede hacer el
perfil Administración y por qué este diseño es más seguro: `docs/ADMINISTRACION_DEL_SISTEMA.md`.

Verificado contra el servidor real con una cuenta desechable `[QA] admin-prueba@kotoduo.test`:
creada con `admin:crear`, su enlace usado con Playwright (sin guardarlo) para fijar la contraseña,
inicio de sesión confirmando que ve Usuarios/Bitácora/Panel general y que puede crear una cuenta,
`admin:enlace` repetido sobre la misma cuenta, y limpieza al final con
`scripts/db/limpiar-datos-qa.js`. Detalle en `docs/BITACORA_DE_SESIONES.md`, sesión del 06-12-2026.
