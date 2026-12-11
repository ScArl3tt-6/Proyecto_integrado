#!/usr/bin/env bash
# Deja la base lista para presentarle el sistema al cliente: hace un respaldo completo primero,
# confirma que quedó en S3, y recién después borra todos los datos de trabajo y cualquier cuenta que
# no sea una de las seis de demostración (ver scripts/db/limpiar-para-presentacion.js y
# docs/ADMINISTRACION_DEL_SISTEMA.md). Ejecutar DENTRO de la instancia (EC2), como el usuario de
# servicio (sst) o con sudo. No apaga el modo demostración: si estaba encendido, sigue encendido.
set -euo pipefail

ARCHIVO_ENV="${SST_ARCHIVO_ENV:-/etc/sst-kotoduo/.env}"
DIRECTORIO_APP="${SST_DIRECTORIO_APP:-/opt/sst-kotoduo}"

if [ ! -f "$ARCHIVO_ENV" ]; then
  echo "No existe $ARCHIVO_ENV. Ajusta SST_ARCHIVO_ENV si la ruta es otra." >&2
  exit 1
fi

cd "$DIRECTORIO_APP"

echo "1) Respaldo completo antes de borrar nada..."
npm run respaldo

echo "2) Limpieza para la presentación (deja solo las seis cuentas de demostración)..."
npm run demo:limpiar -- --si
