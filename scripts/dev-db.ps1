<#
  Local PostgreSQL for center-kasme (portable install, no Docker / no admin).

  Installed at: %LOCALAPPDATA%\pgsql
    - binaries : %LOCALAPPDATA%\pgsql\pgsql\bin
    - data     : %LOCALAPPDATA%\pgsql\data
    - log      : %LOCALAPPDATA%\pgsql\server.log
  Connection : postgresql://school:school@127.0.0.1:5434/school

  Usage:
    powershell -ExecutionPolicy Bypass -File scripts/dev-db.ps1 start
    powershell -ExecutionPolicy Bypass -File scripts/dev-db.ps1 stop
    powershell -ExecutionPolicy Bypass -File scripts/dev-db.ps1 status
    powershell -ExecutionPolicy Bypass -File scripts/dev-db.ps1 restart
#>
param(
  [ValidateSet("start", "stop", "restart", "status")]
  [string]$Action = "start"
)

$ErrorActionPreference = "Stop"

$Root = Join-Path $env:LOCALAPPDATA "pgsql"
$Data = Join-Path $Root "data"
$Bin = Join-Path $Root "pgsql\bin"
$Log = Join-Path $Root "server.log"
$Port = 5434
$PgCtl = Join-Path $Bin "pg_ctl.exe"

if (-not (Test-Path $PgCtl)) {
  throw "PostgreSQL portable introuvable ($PgCtl). Installez-le d'abord (voir README)."
}

function Test-DbUp {
  return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Wait-DbUp([int]$Seconds = 30) {
  for ($i = 0; $i -lt $Seconds; $i++) {
    if (Test-DbUp) { return $true }
    Start-Sleep -Seconds 1
  }
  return $false
}

function Start-Db {
  if (Test-DbUp) {
    Write-Host "PostgreSQL déjà en écoute sur 127.0.0.1:$Port"
    return
  }
  Write-Host "Démarrage de PostgreSQL sur 127.0.0.1:$Port ..."
  & $PgCtl -D $Data -l $Log start
  if (-not (Wait-DbUp)) {
    Write-Host "Échec du démarrage. Dernières lignes du log :"
    Get-Content $Log -Tail 20 -ErrorAction SilentlyContinue
    exit 1
  }
  Write-Host "PostgreSQL prêt : postgresql://school:school@127.0.0.1:$Port/school"
}

function Stop-Db {
  if (-not (Test-DbUp)) {
    Write-Host "PostgreSQL n'est pas en cours d'exécution."
    return
  }
  Write-Host "Arrêt de PostgreSQL ..."
  & $PgCtl -D $Data stop -m fast
}

function Show-Status {
  if (Test-DbUp) {
    Write-Host "PostgreSQL : EN LIGNE sur 127.0.0.1:$Port"
  } else {
    Write-Host "PostgreSQL : ARRÊTÉ (port $Port libre)"
  }
}

switch ($Action) {
  "start"   { Start-Db }
  "stop"    { Stop-Db }
  "restart" { Stop-Db; Start-Db }
  "status"  { Show-Status }
}
