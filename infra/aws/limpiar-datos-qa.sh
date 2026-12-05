#!/usr/bin/env bash
# Borra los datos de prueba que deja la revisión funcional del Paso 4 ("PROMPT 3"): trabajos cuya
# descripción empieza con "[QA] " y cuentas desechables "qa-...@kotoduo.test", en PostgreSQL (con
# el rol propietario) y en MongoDB (con el usuario administrador) — nunca a través de la
# aplicación. Ejecutar DENTRO de la instancia (EC2), como el usuario de servicio (sst) o con sudo.
# Ver scripts/db/limpiar-datos-qa.js para el detalle; confirma al final, con conteos, que no queda
# nada marcado [QA].
set -euo pipefail

ARCHIVO_ENV="${SST_ARCHIVO_ENV:-/etc/sst-kotoduo/.env}"
DIRECTORIO_APP="${SST_DIRECTORIO_APP:-/opt/sst-kotoduo}"

if [ ! -f "$ARCHIVO_ENV" ]; then
  echo "No existe $ARCHIVO_ENV. Ajusta SST_ARCHIVO_ENV si la ruta es otra." >&2
  exit 1
fi

cd "$DIRECTORIO_APP"
npm run db:limpiar-datos-qa
