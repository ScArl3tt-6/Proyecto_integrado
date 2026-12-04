#!/usr/bin/env bash
# Enciende el login de demostración en el servidor (EC2). Ejecutar DENTRO de la instancia, como el
# usuario de servicio (sst) o con sudo. Ver docs/DESPLIEGUE_AWS.md y el riesgo documentado en
# docs/VULNERABILIDADES_CONOCIDAS.md: mientras esté encendido, cualquiera con la URL puede entrar
# con las cuentas de demostración, así que se apaga apenas termina la presentación.
set -euo pipefail

ARCHIVO_ENV="${SST_ARCHIVO_ENV:-/etc/sst-kotoduo/.env}"
SERVICIO="${SST_SERVICIO:-sst-kotoduo}"
DIRECTORIO_APP="${SST_DIRECTORIO_APP:-/opt/sst-kotoduo}"

if [ ! -f "$ARCHIVO_ENV" ]; then
  echo "No existe $ARCHIVO_ENV. Ajusta SST_ARCHIVO_ENV si la ruta es otra." >&2
  exit 1
fi

if [ ! -f "$DIRECTORIO_APP/.demo-credenciales.txt" ]; then
  echo "No hay datos de demostración todavía: deteniendo el servicio y sembrando (servidor apagado, como exige el diseño)."
  sudo systemctl stop "$SERVICIO"
  (cd "$DIRECTORIO_APP" && npm run demo:sembrar)
fi

if grep -q '^SST_MODO_DEMO=' "$ARCHIVO_ENV"; then
  sudo sed -i 's/^SST_MODO_DEMO=.*/SST_MODO_DEMO=1/' "$ARCHIVO_ENV"
else
  echo 'SST_MODO_DEMO=1' | sudo tee -a "$ARCHIVO_ENV" > /dev/null
fi

sudo systemctl restart "$SERVICIO"
sudo systemctl is-active --quiet "$SERVICIO" && echo "Modo demostración ENCENDIDO. Recuerda apagarlo con demo-apagar.sh al terminar." || {
  echo "El servicio no quedó activo tras reiniciar. Revisa: sudo journalctl -u $SERVICIO -n 50" >&2
  exit 1
}
