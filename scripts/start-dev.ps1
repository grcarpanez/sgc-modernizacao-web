# =============================================================================
# Sobe o Backend Java 21 (porta 8080) e o Frontend Next.js (porta 3000)
# Uso:
#   .\scripts\start-dev.ps1             -> usa PostgreSQL 18 (configurado em backend\.env)
#   .\scripts\start-dev.ps1 -LocalH2    -> usa banco local em arquivo (sem precisar do PostgreSQL)
# =============================================================================
param(
    [switch]$LocalH2
)

$env:JAVA_HOME = "$env:USERPROFILE\.tools\jdk-21"
$env:Path = "$env:JAVA_HOME\bin;$env:USERPROFILE\.tools\maven\bin;$env:Path"

$root = Resolve-Path "$PSScriptRoot\.."
$backendArgs = if ($LocalH2) {
    "spring-boot:run -Dspring-boot.run.profiles=local-h2"
} else {
    "spring-boot:run"
}

Write-Host "Iniciando Backend Java 21 na porta 8080..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$env:JAVA_HOME='$env:JAVA_HOME'; `$env:Path='$env:Path'; Set-Location '$root\backend'; mvn $backendArgs"

Write-Host "Iniciando Frontend Next.js na porta 3000..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; npm run dev"

Write-Host ""
Write-Host "Sistema sendo iniciado! Acesse em alguns segundos: http://localhost:3000/marketing/agenda-semanal" -ForegroundColor Green
