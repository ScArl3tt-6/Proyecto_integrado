# Abre un tunel SSH local hacia el MongoDB real de la EC2 (propio, solo en 127.0.0.1:27027 dentro
# del servidor, nunca expuesto a Internet), para usar con un cliente grafico (MongoDB Compass u
# otro) como si fuera una base local. Deja esta ventana abierta mientras uses el cliente; corta el
# tunel con Ctrl+C.
param(
    [string]$Ip = '18.211.57.43',
    [string]$Usuario = 'ubuntu',
    [string]$Llave = (Join-Path $env:USERPROFILE 'Downloads\sst-kotoduo-key.pem'),
    [int]$PuertoLocal = 28027,
    [string]$HostMongo = '127.0.0.1',
    [int]$PuertoMongo = 27027
)
$ErrorActionPreference = 'Stop'
$destino = "$Usuario@$Ip"

Write-Output "Abriendo tunel: 127.0.0.1:$PuertoLocal -> ${HostMongo}:${PuertoMongo} (a traves de $destino)"
Write-Output "Conecta tu cliente a host=127.0.0.1, puerto=$PuertoLocal, usuario=sst_admin, authSource=admin."
Write-Output "Las credenciales (usuario y contrasena de sst_admin) estan en $env:USERPROFILE\sst-claves-bases.txt (fuera del repositorio)."
Write-Output "Deja esta ventana abierta. Para cortar el tunel, cierra esta ventana o presiona Ctrl+C."
ssh -i $Llave -o BatchMode=yes -N -L "${PuertoLocal}:${HostMongo}:${PuertoMongo}" $destino
