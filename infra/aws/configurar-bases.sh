#!/usr/bin/env bash
# Crea en RDS la base sst_kotoduo y los roles sst_app/sst_propietario/sst_pruebas con el esquema
# actual, con TLS (sslmode=verify-full). Se ejecuta EN EL SERVIDOR, como el usuario "sst", con la
# contraseña del usuario maestro de RDS por ENTRADA ESTÁNDAR (nunca como argumento ni variable de
# entorno visible): quien lo invoque por SSH debe "enviarla" por el mismo canal, por ejemplo:
#
#   $pw = $env:SST_RDS_CLAVE_MAESTRA   # ya definida en la terminal local, nunca en este script
#   $pw | ssh -i clave.pem ubuntu@IP 'sudo -u sst bash -s' < infra/aws/configurar-bases.sh
#
# Las contraseñas generadas para sst_app/sst_propietario/sst_pruebas quedan solo en
# /etc/sst-kotoduo/.env (symlink desde /opt/sst-kotoduo/.env); esta terminal nunca las muestra.
set -euo pipefail

export SST_PG_HOST="${SST_PG_HOST:-sst-kotoduo-db.cyhvbyygpbzl.us-east-1.rds.amazonaws.com}"
export SST_PG_ADMIN_USUARIO="${SST_PG_ADMIN_USUARIO:-sst_maestro}"
export SST_PG_SSL=1
export SST_PG_CA="${SST_PG_CA:-/etc/sst-kotoduo/rds-global-bundle.pem}"
export SST_PG_BASE="${SST_PG_BASE:-sst_kotoduo}"

cd /opt/sst-kotoduo
node scripts/db/crear-base-postgres.js

echo "Verificando con psql (sslmode=verify-full) como sst_app..."
set -a; source /etc/sst-kotoduo/.env; set +a
psql "$SST_PG_URL?sslmode=verify-full&sslrootcert=$SST_PG_CA" -c '\conninfo'
