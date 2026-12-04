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
| EC2 (creado a mano en la consola, antes de esta sesión) | `sst-kotoduo-backend` / `i-02b5d0912dff0f097` | Ubuntu 24.04.5 LTS, `t3.small`, disco cifrado 30 GiB, IMDSv2 obligatorio, IP elástica `18.211.57.43`, usuario `ubuntu`, rol de instancia `LabRole`. |
| Grupo de seguridad (creado a mano, antes de esta sesión) | `sst-backend-sg` | 22/tcp solo desde la IP del equipo; 80/tcp abierto. |
| Grupo de seguridad (creado a mano, antes de esta sesión) | `sst-rds-sg` | 5432/tcp solo desde `sst-backend-sg`. |

## Base de datos

| Recurso | Nombre / ID | Notas |
|---|---|---|
| RDS PostgreSQL (creado a mano, antes de esta sesión) | `sst-kotoduo-db` | PostgreSQL 16.16, privada, cifrada, un solo AZ (sin Multi-AZ). Endpoint `sst-kotoduo-db.cyhvbyygpbzl.us-east-1.rds.amazonaws.com:5432`. Usuario maestro `sst_maestro` (contraseña fuera de este repositorio). Confirmada la conectividad TCP desde la EC2 el 04-12-2026; **la base `sst_kotoduo` y los roles de aplicación (`sst_app`, `sst_propietario`, `sst_pruebas`) todavía no se crearon** — bloqueado hasta tener la contraseña del usuario maestro (ver `docs/BITACORA_DE_SESIONES.md`). Script: `infra/aws/configurar-bases.sh`. |
| MongoDB (self-managed, creado en esta sesión) | servicio `mongodb-sst` en la propia EC2 | MongoDB 8.0.38 Community + Database Tools 100.20.1, solo en `127.0.0.1:27027`, con `--auth`, datos en `/var/lib/mongodb-sst`. Usuarios creados: `sst_admin` (root, solo para Compass), `sst_app` (readWrite sobre `sst_kotoduo`), `sst_pruebas` (readWrite+dbAdmin, para la suite automática). No es un recurso de AWS (no se etiqueta), vive dentro de la EC2. |

## Almacenamiento

| Recurso | Nombre / ID | Notas |
|---|---|---|
| S3 (creado a mano, antes de esta sesión) | `sst-kotoduo-respaldos-7x4k2` | Privado, versionado. Destino de `npm run respaldo` vía `aws s3 cp` con el rol de la instancia (sin credenciales en el servidor). Timers: `infra/aws/respaldo-diario.timer` / `respaldo-prueba.timer` (instalados, pendientes de habilitar hasta que exista `SST_PG_PROPIETARIO_URL`). |

## Servidor (dentro de la EC2, no son recursos de AWS aparte)

| Elemento | Detalle |
|---|---|
| Usuario de servicio | `sst` (sistema, sin shell de login, sin privilegios). |
| Código de la app | `/opt/sst-kotoduo` (desplegado con `git archive` por SSH, `infra/aws/desplegar-codigo.ps1`). |
| Secretos | `/etc/sst-kotoduo/.env` (600, dueño `sst`; `/opt/sst-kotoduo/.env` es un enlace simbólico al mismo archivo). Contiene ya `SST_MONGO_*`, `SST_JWT_SECRETO`, `SST_MFA_CLAVE` (generados en el servidor, nunca impresos); **faltan los `SST_PG_*` de RDS**. |
| Paquete CA de RDS | `/etc/sst-kotoduo/rds-global-bundle.pem` (público, no es secreto). |
| Secreto de origen (Nginx) | `/etc/sst-kotoduo/origen-secreto.txt` y `/etc/nginx/snippets/origen-verify.conf` (600, dueño `root`; copia local en `%USERPROFILE%\sst-origen.txt`). Comprobado: sin la cabecera `X-Origin-Verify` correcta, Nginx responde 403. |
| Nginx | Proxy inverso 80 → 127.0.0.1:3000, `server_tokens off`, `client_max_body_size 10m`, agrega `X-Forwarded-For`/`X-Forwarded-Proto`. Activo. |
| Unidad systemd de la app | `sst-kotoduo.service`, instalada y habilitada, **sin iniciar** (falta `SST_PG_*`). |
| Unidad systemd de MongoDB | `mongodb-sst.service`, activa y habilitada al inicio. |
