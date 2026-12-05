#!/usr/bin/env bash
# Configura Nginx como proxy inverso (80 -> 127.0.0.1:3000) delante de SST Kotoduo, con el
# control X-Origin-Verify: cualquier solicitud sin esa cabecera (con el secreto correcto) recibe
# 403. El secreto se genera aquí mismo, al azar, y nunca se imprime en la salida de este script;
# queda en dos archivos del servidor, ambos leíbles solo por root:
#   /etc/sst-kotoduo/origen-secreto.txt      (copia de referencia, para rotarlo o copiarlo)
#   /etc/nginx/snippets/origen-verify.conf   (el que de verdad usa Nginx)
# Idempotente: si ya existe un secreto, se reutiliza (no se genera uno nuevo cada vez que se corre).
set -euo pipefail

SST_DIR_ETC="${SST_DIR_ETC:-/etc/sst-kotoduo}"
ARCHIVO_SECRETO="$SST_DIR_ETC/origen-secreto.txt"
ARCHIVO_SNIPPET=/etc/nginx/snippets/origen-verify.conf
ARCHIVO_SITIO=/etc/nginx/sites-available/sst-kotoduo

if [ "$(id -u)" -ne 0 ]; then echo "Este script necesita sudo/root." >&2; exit 1; fi

mkdir -p "$SST_DIR_ETC" /etc/nginx/snippets
if [ ! -s "$ARCHIVO_SECRETO" ]; then
  openssl rand -hex 32 > "$ARCHIVO_SECRETO"
  echo "Secreto de origen generado (nuevo)."
else
  echo "Secreto de origen ya existía, se reutiliza."
fi
chmod 600 "$ARCHIVO_SECRETO"
chown root:root "$ARCHIVO_SECRETO"

secreto="$(cat "$ARCHIVO_SECRETO")"
printf 'if ($http_x_origin_verify != "%s") { return 403; }\n' "$secreto" > "$ARCHIVO_SNIPPET"
unset secreto
chmod 600 "$ARCHIVO_SNIPPET"
chown root:root "$ARCHIVO_SNIPPET"

cat > "$ARCHIVO_SITIO" <<'EOF'
server {
    listen 80 default_server;
    server_name _;
    server_tokens off;
    client_max_body_size 10m;

    include /etc/nginx/snippets/origen-verify.conf;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        # "https" fijo, no $scheme: esta ubicación solo se alcanza DESPUÉS del include de arriba
        # (si no vino el secreto correcto, ya se respondió 403 antes de llegar aquí), y la única
        # entrada pública real es la URL de API Gateway, que termina HTTPS hacia el cliente; API
        # Gateway no reenvía su propio X-Forwarded-Proto a esta integración, así que $scheme (la
        # conexión API Gateway -> Nginx, que sí es HTTP) daría siempre "http" y rompería la cookie
        # de sesión "Secure" (ver src/modulos/auth/rutasAutenticacion.js, req.secure).
        proxy_set_header X-Forwarded-Proto https;
    }
}
EOF

sed -i 's/^\s*server_tokens\s\+on;/server_tokens off;/' /etc/nginx/nginx.conf 2>/dev/null || true
grep -q '^\s*server_tokens\s\+off;' /etc/nginx/nginx.conf || sed -i '/http {/a \    server_tokens off;' /etc/nginx/nginx.conf

ln -sf "$ARCHIVO_SITIO" /etc/nginx/sites-enabled/sst-kotoduo
rm -f /etc/nginx/sites-enabled/default

nginx -t
systemctl enable --now nginx
systemctl reload nginx
echo "Nginx configurado y recargado. Estado: $(systemctl is-active nginx)"
