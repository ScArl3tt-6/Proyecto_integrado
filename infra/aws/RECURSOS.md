# Recursos de AWS — SST Kotoduo

Todo lo de esta lista está etiquetado `Proyecto=sst-kotoduo`. Cuenta AWS Academy (Learner Lab, sin
roles IAM propios: la instancia usa `LabRole`). Región **us-east-1**. Nada de esto incluye
secretos (contraseñas, claves, el `.pem`); esos viven solo en `/etc/sst-kotoduo/.env` (en el
servidor) o en archivos locales fuera del repositorio (ver `docs/DESPLIEGUE_AWS.md`).

Los recursos marcados "(creado a mano en la consola, antes de esta sesión)" no los creó este
script ni el CLI: ya existían cuando empezó esta sesión (prompt 2); se documentan aquí para que la
lista quede completa.

## Red y cómputo

| Recurso | Nombre / ID | Notas |
|---|---|---|
| API Gateway (creado a mano en la consola, 05-12-2026) | `sst-kotoduo-api` / `vpqia3l9di` | HTTP API, etapa `$default`. URL pública `https://vpqia3l9di.execute-api.us-east-1.amazonaws.com`. Límite de tasa: 20 solicitudes/segundo en régimen, ampliación (burst) de 40. La integración hacia Nginx (`http://18.211.57.43`) agrega el encabezado `X-Origin-Verify` con el secreto del servidor; el cliente público nunca lo envía ni lo conoce. `SST_URL_BASE` del servidor apunta a esta URL desde el 05-12-2026. |
| EC2 (creado a mano en la consola, antes de esta sesión) | `sst-kotoduo-backend` / `i-02b5d0912dff0f097` | Ubuntu 24.04.5 LTS, `t3.small`, disco cifrado 30 GiB, IMDSv2 obligatorio, IP elástica `18.211.57.43`, usuario `ubuntu`, rol de instancia `LabRole`. |
| Grupo de seguridad (creado a mano, antes de esta sesión) | `sst-backend-sg` | 22/tcp solo desde la IP del equipo; 80/tcp abierto (necesario para que API Gateway le hable; Nginx exige igual el secreto de origen). |
| Grupo de seguridad (creado a mano, antes de esta sesión) | `sst-rds-sg` | 5432/tcp solo desde `sst-backend-sg`. |

## Base de datos

| Recurso | Nombre / ID | Notas |
|---|---|---|
| RDS PostgreSQL (creado a mano, antes de esta sesión) | `sst-kotoduo-db` | PostgreSQL 16.16, privada, cifrada, un solo AZ (sin Multi-AZ), TLS obligatorio (`sslmode=verify-full`, paquete CA `rds-global-bundle.pem`). Endpoint `sst-kotoduo-db.cyhvbyygpbzl.us-east-1.rds.amazonaws.com:5432`. Usuario maestro `sst_maestro` (contraseña fuera de este repositorio, usada solo una vez para crear los roles de aplicación). Base `sst_kotoduo` y roles `sst_app`, `sst_propietario`, `sst_pruebas` creados y con permisos el 04-12-2026 (`infra/aws/configurar-bases.sh`); esquema y datos de siembra aplicados. |
| MongoDB (self-managed, creado en esta sesión) | servicio `mongodb-sst` en la propia EC2 | MongoDB 8.0.38 Community + Database Tools 100.20.1, solo en `127.0.0.1:27027`, con `--auth`, datos en `/var/lib/mongodb-sst`. Usuarios creados: `sst_admin` (root, solo para Compass), `sst_app` (readWrite sobre `sst_kotoduo`), `sst_pruebas` (readWrite+dbAdmin, para la suite automática). No es un recurso de AWS (no se etiqueta), vive dentro de la EC2. |

## Almacenamiento

| Recurso | Nombre / ID | Notas |
|---|---|---|
| S3 (creado a mano, antes de esta sesión) | `sst-kotoduo-respaldos-7x4k2` | Privado, versionado. Destino de `npm run respaldo` vía `aws s3 cp` con el rol de la instancia (sin credenciales en el servidor). Timers: `infra/aws/respaldo-diario.timer` / `respaldo-prueba.timer`, instalados, habilitados y probados manualmente el 04-12-2026 (respaldo y restauración de prueba exitosos, ver `evidencias/aws_2026-12-04/respaldo_servidor_real.txt`). Desde el 11-12-2026 (Tarea 2, meta de 1 hora de pérdida máxima): también `respaldo-mongo-horario.timer` (MongoDB cada hora, prefijo `mongo-horario/`). Ciclo de vida (`infra/aws/respaldo-s3-lifecycle.json`): respaldo horario expira a los 2 días, respaldo diario combinado a los 7 días, versiones viejas a los 35 días. |

## Servidor (dentro de la EC2, no son recursos de AWS aparte)

| Elemento | Detalle |
|---|---|
| Usuario de servicio | `sst` (sistema, sin shell de login, sin privilegios). |
| Código de la app | `/opt/sst-kotoduo` (desplegado con `git archive` por SSH, `infra/aws/desplegar-codigo.ps1`). |
| Secretos | `/etc/sst-kotoduo/.env` (600, dueño `sst`; `/opt/sst-kotoduo/.env` es un enlace simbólico al mismo archivo). Contiene `SST_MONGO_*`, `SST_JWT_SECRETO`, `SST_MFA_CLAVE`, `SST_PG_URL`/`SST_PG_PROPIETARIO_URL`/`SST_PG_PRUEBAS_URL`, `SST_PG_SSL=1`, `SST_PG_CA` (generados/creados en el servidor, nunca impresos). `SST_URL_BASE` apunta a la URL pública de API Gateway desde el 05-12-2026. `SST_MODO_DEMO` queda en `0` fuera de una presentación (se enciende con `infra/aws/demo-encender.sh` y se apaga con `demo-apagar.sh`); **encendido temporalmente desde el 05-12-2026** para ensayar y presentar — apagar con `demo-apagar.sh` el mismo día de la presentación (viernes 11-12-2026). |
| Paquete CA de RDS | `/etc/sst-kotoduo/rds-global-bundle.pem` (público, no es secreto). |
| Secreto de origen (Nginx) | `/etc/sst-kotoduo/origen-secreto.txt` y `/etc/nginx/snippets/origen-verify.conf` (600, dueño `root`; copia local en `%USERPROFILE%\sst-origen.txt`). Comprobado: sin la cabecera `X-Origin-Verify` correcta, Nginx responde 403 (directo a la IP y a través de API Gateway). |
| Nginx | Proxy inverso 80 → 127.0.0.1:3000, `server_tokens off`, `client_max_body_size 10m`, agrega `X-Forwarded-For` y `X-Forwarded-Proto: https` fijo (no `$scheme`: API Gateway no reenvía el suyo en esta integración, y `$scheme` daría siempre "http", rompiendo la cookie `Secure`; ver `infra/aws/nginx-configurar.sh`). Activo. |
| Unidad systemd de la app | `sst-kotoduo.service`, instalada, habilitada y **activa** desde el 04-12-2026. |
| Unidad systemd de MongoDB | `mongodb-sst.service`, activa y habilitada al inicio. |
| Limpieza de datos de prueba (QA) | `infra/aws/limpiar-datos-qa.sh` (`npm run db:limpiar-datos-qa` dentro de `/opt/sst-kotoduo`), con el rol `sst_propietario` y el usuario administrador de MongoDB (su URI sale de `/opt/sst-kotoduo/.mongo-admin-credenciales.txt`, nunca de un `.env`). Borra trabajos marcados `[QA] ` y cuentas `qa-...@kotoduo.test`, con todo lo que depende de ellos en ambas bases. Usado el 05-12-2026 tras el Paso 4 (`evidencias/qa_funcional_2026-12-05/`); conteos finales en 0. |
