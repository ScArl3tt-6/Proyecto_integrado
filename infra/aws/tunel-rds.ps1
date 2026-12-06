# Abre un túnel SSH local hacia la base PostgreSQL real en RDS (puerto 5432, no expuesto a
# Internet), para usar con un cliente gráfico (pgAdmin u otro) como si fuera una base local.
# Deja esta ventana abierta mientras uses el cliente; corta el túnel con Ctrl+C.
param(
    [string]$Ip = '18.211.57.43',
    [string]$Usuario = 'ubuntu',
    [string]$Llave = (Join-Path $env:USERPROFILE 'Downloads\sst-kotoduo-key.pem'),
    [int]$PuertoLocal = 5433,
    [string]$EndpointRds = 'sst-kotoduo-db.cyhvbyygpbzl.us-east-1.rds.amazonaws.com',
    [int]$PuertoRds = 5432
)
$ErrorActionPreference = 'Stop'
$destino = "$Usuario@$Ip"

Write-Output "Abriendo tunel: 127.0.0.1:$PuertoLocal -> ${EndpointRds}:${PuertoRds} (a traves de $destino)"
Write-Output "Conecta tu cliente a host=127.0.0.1, puerto=$PuertoLocal, base=sst_kotoduo, usuario=sst_app, con SSL (verificacion completa)."
Write-Output "Las credenciales (usuario y contrasena de sst_app) estan en $env:USERPROFILE\sst-claves-bases.txt (fuera del repositorio)."
Write-Output "Deja esta ventana abierta. Para cortar el tunel, cierra esta ventana o presiona Ctrl+C."
ssh -i $Llave -o BatchMode=yes -N -L "${PuertoLocal}:${EndpointRds}:${PuertoRds}" $destino
