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

$root = (Resolve-Path "$PSScriptRoot\..").Path

# 1. Encerra automaticamente versoes antigas do SGC que ainda estejam usando as portas 8080 ou 3000
foreach ($port in @(8080, 3000)) {
    $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($conns) {
        $procIds = $conns | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($procId in $procIds) {
            $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction SilentlyContinue
            if ($proc -and (
                $proc.CommandLine -like "*SgcBackendApplication*" -or
                $proc.CommandLine -like "*sgcefege*" -or
                $proc.Name -in @("java.exe", "node.exe")
            )) {
                Write-Host "Encerrando instancia anterior na porta $port ($($proc.Name), PID $procId)..." -ForegroundColor Yellow
                Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
            }
        }
    }
}
Start-Sleep -Milliseconds 800

# 2. Define o perfil via variavel de ambiente (herdada pela janela filha, sem bugs de aspas no PowerShell 5.1)
if ($LocalH2) {
    $env:SPRING_PROFILES_ACTIVE = "local-h2"
} else {
    Remove-Item Env:SPRING_PROFILES_ACTIVE -ErrorAction SilentlyContinue
}

Write-Host "Iniciando Backend Java 21 na porta 8080 $(if ($LocalH2) { '(modo banco local H2)' } else { '(modo PostgreSQL 18)' })..." -ForegroundColor Cyan
Start-Process powershell -WorkingDirectory "$root\backend" -ArgumentList "-NoExit", "-Command", "mvn spring-boot:run"

Write-Host "Iniciando Frontend Next.js na porta 3000..." -ForegroundColor Cyan
Start-Process powershell -WorkingDirectory "$root\frontend" -ArgumentList "-NoExit", "-Command", "npm run dev"

Write-Host ""
Write-Host "Sistema sendo iniciado! Aguarde ~10 segundos e acesse:" -ForegroundColor Green
Write-Host "  http://localhost:3000/marketing/agenda-semanal" -ForegroundColor White
