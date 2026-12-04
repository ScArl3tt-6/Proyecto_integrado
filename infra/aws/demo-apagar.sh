#!/usr/bin/env bash
# Apaga el login de demostración en el servidor (EC2). Ejecutar DENTRO de la instancia.
# Hacerlo apenas termine la presentación: ver el riesgo documentado en
# docs/VULNERABILIDADES_CONOCIDAS.md.
set -euo pipefail

ARCHIVO_ENV="${SST_ARCHIVO_ENV:-/etc/sst-kotoduo/.env}"
SERVICIO="${SST_SERVICIO:-sst-kotoduo}"

if [ ! -f "$ARCHIVO_ENV" ]; then
  echo "No existe $ARCHIVO_ENV. Ajusta SST_ARCHIVO_ENV si la ruta es otra." >&2
  exit 1
fi

if grep -q '^SST_MODO_DEMO=' "$ARCHIVO_ENV"; then
  sudo sed -i 's/^SST_MODO_DEMO=.*/SST_MODO_DEMO=0/' "$ARCHIVO_ENV"
else
  echo 'SST_MODO_DEMO=0' | sudo tee -a "$ARCHIVO_ENV" > /dev/null
fi

sudo systemctl restart "$SERVICIO"
sudo systemctl is-active --quiet "$SERVICIO" && echo "Modo demostración APAGADO." || {
  echo "El servicio no quedó activo tras reiniciar. Revisa: sudo journalctl -u $SERVICIO -n 50" >&2
  exit 1
}
