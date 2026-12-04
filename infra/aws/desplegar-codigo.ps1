# Despliega el código local (HEAD, con "git archive", sin depender de GitHub) al servidor EC2 por
# SSH e instala las dependencias de producción. Ejecutar desde la raíz del repositorio, en Windows.
param(
    [string]$Ip = '18.211.57.43',
    [string]$Usuario = 'ubuntu',
    [string]$Llave = (Join-Path $env:USERPROFILE 'Downloads\sst-kotoduo-key.pem'),
    [string]$DirApp = '/opt/sst-kotoduo'
)
$ErrorActionPreference = 'Stop'
$destino = "$Usuario@$Ip"

Write-Output "Empaquetando HEAD (git archive) y enviando a ${destino}:${DirApp} ..."
git archive HEAD | ssh -i $Llave -o BatchMode=yes $destino "sudo mkdir -p $DirApp && sudo tar -x -C $DirApp"
if ($LASTEXITCODE -ne 0) { throw "Fallo al enviar/extraer el código (código $LASTEXITCODE)." }

Write-Output "Instalando dependencias de producción (npm ci --omit=dev) en el servidor..."
ssh -i $Llave -o BatchMode=yes $destino "cd $DirApp && sudo npm ci --omit=dev && sudo chown -R sst:sst $DirApp"
if ($LASTEXITCODE -ne 0) { throw "Fallo npm ci en el servidor (código $LASTEXITCODE)." }

Write-Output "Despliegue de código completo."
