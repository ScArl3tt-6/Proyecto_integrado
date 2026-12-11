#!/usr/bin/env bash
# Instala y habilita los timers de systemd del respaldo diario (PostgreSQL + MongoDB), del respaldo
# horario de MongoDB (Tarea 2b, 11-12-2026: meta de 1 hora de perdida maxima) y de la prueba de
# restauracion mensual. Necesita que /etc/sst-kotoduo/.env ya tenga SST_PG_PROPIETARIO_URL,
# SST_PG_PRUEBAS_URL y SST_RESPALDO_S3 (los crea infra/aws/configurar-bases.sh).
set -euo pipefail
if [ "$(id -u)" -ne 0 ]; then echo "Este script necesita sudo/root." >&2; exit 1; fi

for archivo in respaldo-diario.service respaldo-diario.timer respaldo-mongo-horario.service respaldo-mongo-horario.timer respaldo-prueba.service respaldo-prueba.timer; do
  cp "/opt/sst-kotoduo/infra/aws/$archivo" "/etc/systemd/system/$archivo"
done
systemctl daemon-reload
systemctl enable --now respaldo-diario.timer respaldo-mongo-horario.timer respaldo-prueba.timer
systemctl list-timers 'respaldo-*' --no-pager
