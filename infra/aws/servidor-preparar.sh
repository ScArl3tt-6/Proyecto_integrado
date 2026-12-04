#!/usr/bin/env bash
# Prepara el servidor EC2 (Ubuntu 24.04) para SST Kotoduo: paquetes, usuario de servicio,
# carpetas y MongoDB propio (systemd, solo 127.0.0.1:27027, con --auth). Idempotente: se puede
# volver a ejecutar sin romper nada si ya se corrió antes. No crea nada en RDS ni toca
# PostgreSQL: eso lo hace infra/aws/configurar-bases.sh, aparte, porque necesita la contraseña
# del usuario maestro.
#
# Uso: copiar este archivo al servidor y ejecutarlo con sudo, o pegarlo por SSH:
#   ssh -i clave.pem ubuntu@IP 'sudo bash -s' < infra/aws/servidor-preparar.sh
set -euo pipefail

SST_USUARIO="${SST_USUARIO:-sst}"
SST_DIR_APP="${SST_DIR_APP:-/opt/sst-kotoduo}"
SST_DIR_ETC="${SST_DIR_ETC:-/etc/sst-kotoduo}"
MONGO_PUERTO="${SST_MONGO_PUERTO:-27027}"
MONGO_DBPATH="${SST_MONGO_DBPATH:-/var/lib/mongodb-sst}"
MONGO_LOGPATH="/var/log/mongodb-sst/mongod.log"

if [ "$(id -u)" -ne 0 ]; then echo "Este script necesita sudo/root." >&2; exit 1; fi

echo "== Actualizando paquetes =="
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get upgrade -qq -y

echo "== Node.js 24 =="
if ! command -v node >/dev/null || [ "$(node --version | cut -d. -f1 | tr -d v)" -lt 24 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
node --version

echo "== Nginx =="
apt-get install -y nginx
nginx -v

echo "== Herramientas varias (git, unzip, postgresql-client-16) =="
apt-get install -y git unzip postgresql-client-16
psql --version

echo "== AWS CLI v2 =="
if ! command -v aws >/dev/null; then
  tmp="$(mktemp -d)"
  curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-$(uname -m).zip" -o "$tmp/awscliv2.zip"
  unzip -q "$tmp/awscliv2.zip" -d "$tmp"
  "$tmp/aws/install"
  rm -rf "$tmp"
fi
aws --version

echo "== MongoDB 8 Community + Database Tools =="
if ! command -v mongod >/dev/null; then
  curl -fsSL https://pgp.mongodb.com/server-8.0.asc | gpg --dearmor -o /usr/share/keyrings/mongodb-server-8.0.gpg
  echo "deb [arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg] https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse" \
    > /etc/apt/sources.list.d/mongodb-org-8.0.list
  apt-get update -qq
  apt-get install -y mongodb-org mongodb-database-tools
  systemctl disable --now mongod 2>/dev/null || true # el paquete trae su propio servicio por defecto; se usa uno propio (puerto y dbpath distintos)
fi
mongod --version | head -1
mongodump --version | head -1

echo "== Usuario de servicio \"$SST_USUARIO\" y carpetas =="
id "$SST_USUARIO" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "$SST_USUARIO"
mkdir -p "$SST_DIR_APP" "$SST_DIR_ETC"
chown "$SST_USUARIO:$SST_USUARIO" "$SST_DIR_APP" "$SST_DIR_ETC"
chmod 750 "$SST_DIR_ETC" # solo sst y root pueden entrar (ahí vive el .env con los secretos)

echo "== MongoDB propio: solo 127.0.0.1:$MONGO_PUERTO, con --auth, datos en $MONGO_DBPATH =="
mkdir -p "$MONGO_DBPATH" "$(dirname "$MONGO_LOGPATH")"
chown -R mongodb:mongodb "$MONGO_DBPATH" "$(dirname "$MONGO_LOGPATH")"
chmod 750 "$MONGO_DBPATH"
cat > /etc/systemd/system/mongodb-sst.service <<EOF
[Unit]
Description=MongoDB (SST Kotoduo, puerto $MONGO_PUERTO)
After=network.target

[Service]
User=mongodb
Group=mongodb
ExecStart=/usr/bin/mongod --bind_ip 127.0.0.1 --port $MONGO_PUERTO --dbpath $MONGO_DBPATH --logpath $MONGO_LOGPATH --auth
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now mongodb-sst
sleep 2
systemctl is-active mongodb-sst

echo "== Paquete de la entidad certificadora de RDS (TLS, sslmode=verify-full) =="
curl -fsSL https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem -o "$SST_DIR_ETC/rds-global-bundle.pem"
chmod 644 "$SST_DIR_ETC/rds-global-bundle.pem" # certificado público, no es un secreto

echo "== Listo. Resumen =="
echo "node: $(node --version) | nginx: $(nginx -v 2>&1) | psql: $(psql --version)"
echo "mongod: $(mongod --version | head -1) | aws cli: $(aws --version)"
echo "usuario de servicio: $SST_USUARIO | app: $SST_DIR_APP | secretos: $SST_DIR_ETC"
echo "MongoDB propio activo en 127.0.0.1:$MONGO_PUERTO: $(systemctl is-active mongodb-sst)"
