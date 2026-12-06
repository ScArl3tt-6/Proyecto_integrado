# SST Kotoduo: núcleo funcional

Sistema de Seguimiento y Trazabilidad de Trabajos Productivos de Kotoduo. API REST en Node.js con PostgreSQL (base estructurada) y MongoDB (base documental). Anexo A del Informe N.º 2, Proyecto Integrado.

## Requisitos

- Node.js 24
- PostgreSQL 16 real, instalado y corriendo en `127.0.0.1:5432`
- MongoDB 8 real, instalado (el proyecto lo arranca con autenticación en `127.0.0.1:27027`)

## Preparar el entorno (una sola vez)

```
npm install
npm run db:crear          # pide la contraseña del superusuario postgres (no se guarda ni se repite)
npm run mongo:iniciar     # arranca MongoDB con autenticación y crea sus usuarios
```

`npm run db:crear` crea la base `sst_kotoduo` y tres roles de PostgreSQL con privilegios mínimos
(`sst_app`, `sst_propietario`, `sst_pruebas`) y guarda sus credenciales en `.env`. `npm run
mongo:iniciar` hace lo mismo para MongoDB (`sst_admin`, `sst_app`, `sst_pruebas`). Después de este
paso, la contraseña del superusuario `postgres` no se vuelve a pedir. Detalle completo en
`docs/VER_LAS_BASES_DE_DATOS.md` (incluye cómo conectarse con pgAdmin 4 y MongoDB Compass).

Para iniciar la API sin datos de ejemplo: completa `SST_JWT_SECRETO` en `.env` (32 caracteres o
más) y ejecuta `npm run inicio`.

### Si tu base ya existía antes del cifrado del secreto MFA (21-11-2026)

`npm run db:cifrar-mfa` cifra en reposo el secreto de la verificación en dos pasos (antes se
guardaba en claro) y genera `SST_MFA_CLAVE` en `.env` si todavía no existe. **Ejecútalo antes de
reiniciar el servidor** si tu base ya tenía alguna cuenta con MFA activado (o con una activación
sin confirmar): el servidor, con el código nuevo, siempre intenta descifrar ese campo, así que una
base sin migrar deja a esas cuentas sin poder volver a iniciar sesión con MFA hasta que se corra
esta migración. Guarda `SST_MFA_CLAVE` en un lugar privado (un gestor de contraseñas, no el
repositorio ni ningún chat): si se pierde, los secretos ya cifrados no se pueden recuperar, y no
hay forma de que el servidor use una clave distinta a la que cifró cada secreto. Detalle completo
en `evidencias/defectos.md` (DEF-53) y `docs/CAMBIOS_RESPECTO_AL_DISENO.md`.

## Comandos

```
npm run pruebas        # CP-01 a CP-46 con cobertura, contra PostgreSQL y MongoDB reales
npm run verificar      # entorno, conexión, mínimo privilegio y un ciclo escritura/lectura/limpieza
npm run rendimiento    # CP-33 (autocannon)
npm run lint           # ESLint con reglas de seguridad
node rendimiento/evidenciaBases.js   # evidencia de las secciones 6.3 a 6.5
node rendimiento/indices.js          # evidencia de optimización con y sin índices (3.1.2.4)
```

## Probar el prototipo con datos de demostración

```
npm run demo:sembrar  # crea las 6 cuentas y 6 trabajos de ejemplo
npm run demo          # completa SST_JWT_SECRETO si falta y abre la API
```

Abre `http://localhost:3000`. Las contraseñas de las cuentas de demostración quedan solo en
`.demo-credenciales.txt` (se genera de nuevo en cada siembra y nunca se sube al repositorio).

## Administración del sistema

El sistema no trae ninguna cuenta ni contraseña por defecto. Para crear el primer administrador de
una instalación real (o uno adicional):

```
npm run admin:crear -- --correo alguien@kotoduo.cl --nombre "Nombre Apellido"
npm run admin:enlace -- --correo alguien@kotoduo.cl   # recuperación si se pierde el acceso
```

Ambos exigen acceso al servidor y a las claves de la base (no hay endpoint web para esto) y
entregan un enlace de un solo uso **solo en la terminal** de quien los ejecuta, nunca en un archivo.
Detalle completo, qué puede hacer el perfil Administración y por qué este diseño es más seguro:
`docs/ADMINISTRACION_DEL_SISTEMA.md`.

## Respaldo y restauración

```
npm run respaldo          # pg_dump -Fc de PostgreSQL + mongodump --gzip de MongoDB (con los PDF de GridFS)
npm run respaldo:probar   # restaura el último respaldo en bases temporales y comprueba que sirve
```

- Los archivos quedan en `respaldos/` con la fecha y hora en el nombre
  (`postgres_sst_kotoduo_AAAA-MM-DD_HH-mm-ss.dump` y `mongo_sst_kotoduo_AAAA-MM-DD_HH-mm-ss.archive.gz`).
  **`respaldos/` está en `.gitignore`: nunca se sube a git**, porque contiene datos de las cuentas.
- Las credenciales se leen de `.env` (rol `sst_propietario`) y del archivo local
  `.mongo-admin-credenciales.txt` o de `SST_MONGO_ADMIN_URI` (usuario `sst_admin`); nunca se imprimen.
- Se necesita **MongoDB Database Tools** (`mongodump` y `mongorestore`):
  `winget install --id MongoDB.DatabaseTools -e`. Se buscan en `SST_MONGO_TOOLS_BIN`, en el PATH y en
  `C:\Program Files\MongoDB\Tools`. Las herramientas de PostgreSQL (`pg_dump`, `pg_restore`) se buscan en
  `SST_PG_BIN`, en el PATH y en `C:\Program Files\PostgreSQL`, usando la misma versión mayor que el servidor.
  Si falta alguna, el comando se detiene y lo dice; no usa alternativas.
- `respaldo:probar` restaura solo en las bases temporales `sst_restauracion` (PostgreSQL y MongoDB), nunca
  sobre las reales; cuenta filas, compara cada colección con la base real, revisa el vínculo de cada diseño
  (`diseno.ref_documento` → `propuestas_diseno` → `disenos.files`), mide el tiempo y borra las bases
  temporales aunque algo falle. Evidencia: `evidencias/respaldo_2026-12-02/`.
- **La clave `SST_MFA_CLAVE` se guarda aparte** (administrador de contraseñas), nunca junto a los respaldos:
  quien tuviera ambos podría abrir los secretos del segundo factor. Tampoco se respaldan `.env` ni las
  credenciales dentro de `respaldos/`. Plan completo: `docs/PLAN_DE_MANTENCION.md`.

## Arranque de MongoDB

MongoDB no es un servicio de Windows: se inicia con `npm run mongo:iniciar` (si ya está activo, lo dice y no
hace nada). Para que se inicie solo al abrir sesión se usa una tarea programada del usuario, sin privilegios
elevados y sin tocar los servicios de Windows. **Crearla exige una terminal de administrador en este equipo**
(sin ella `schtasks` responde «Acceso denegado»), así que no está instalada todavía. Desde una terminal
de administrador (CMD), en una sola línea:

```
schtasks /create /tn "SST Kotoduo - MongoDB" /sc onlogon /rl limited /f /tr "cmd /c cd /d \"RUTA\DEL\PROYECTO\" && \"C:\Program Files\nodejs\node.exe\" scripts\db\mongo-iniciar.js"
```

Cambia `RUTA\DEL\PROYECTO` por la carpeta del proyecto (la ruta de Node sale de `where node`). El mismo
comando, con otro disparador, se probó con éxito el 02-12-2026 (resultado 0) y la tarea de prueba se borró.

```
schtasks /query /tn "SST Kotoduo - MongoDB"       # ver si existe y su estado
schtasks /run /tn "SST Kotoduo - MongoDB"         # ejecutarla ahora
schtasks /end /tn "SST Kotoduo - MongoDB"         # detenerla si está corriendo
schtasks /change /tn "SST Kotoduo - MongoDB" /disable   # desactivarla
schtasks /delete /tn "SST Kotoduo - MongoDB" /f   # borrarla
```

## Despliegue en AWS

Para la presentación del 11-12-2026 el sistema también corre en AWS (EC2 + RDS PostgreSQL + S3,
detrás de Nginx). Ver `docs/DESPLIEGUE_AWS.md` (arquitectura, decisiones, cómo conectarse y
reiniciar servicios), `infra/aws/RECURSOS.md` (recursos creados) y `docs/VULNERABILIDADES_CONOCIDAS.md`.

## Estructura

- `src/db`: esquema, datos base y conexión a ambas bases
- `src/dominio`: reglas del flujo, permisos, contraseñas y archivos
- `src/middleware`: autenticación, autorización, CSRF, validación y errores
- `src/modulos`: auth, trabajos, disenos, catalogos, panel, usuarios y auditoria
- `web`: front-end (HTML, CSS y JavaScript sin build), servido por la misma API
- `scripts`: siembra y arranque de datos de demostración, alta del primer administrador y
  recuperación de acceso por consola (`admin-crear.js`, `admin-enlace.js`)
- `scripts/db`: preparación de PostgreSQL y MongoDB reales (roles, privilegios mínimos)
- `tests`: unitarias, integración y seguridad
- `rendimiento`: prueba de carga y generación de evidencias
- `evidencias`: salidas de las ejecuciones
- `docs`: documentación técnica (bases de datos, cambios respecto al diseño)
