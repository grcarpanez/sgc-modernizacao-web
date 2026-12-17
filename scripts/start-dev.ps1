# =============================================================================
# Sobe o Backend Java 21 (porta 8080) e o Frontend Next.js (porta 3000)
# Uso:
#   .\scripts\start-dev.ps1             -> usa banco local de rascunho H2 (padrao durante o desenvolvimento)
#   .\scripts\start-dev.ps1 -Postgres   -> usa PostgreSQL 18 (configurado em backend\.env)
# =============================================================================
param(
    [switch]$Postgres,
    [switch]$LocalH2
)

$env:JAVA_HOME = "$env:USERPROFILE\.tools\jdk-21"
$env:Path = "$env:JAVA_HOME\bin;$env:USERPROFILE\.tools\maven\bin;$env:Path"

$root = (Resolve-Path "$PSScriptRoot\..").Path
$usePostgres = $Postgres.IsPresent -and -not $LocalH2.IsPresent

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

# 2. Define o perfil via variavel de ambiente (padrao: banco local de rascunho H2)
if ($usePostgres) {
    Remove-Item Env:SPRING_PROFILES_ACTIVE -ErrorAction SilentlyContinue
} else {
    $env:SPRING_PROFILES_ACTIVE = "local-h2"
    # Limpa eventual trava orfa deixada por encerramento forcado do processo Java anterior
    $h2Lock = Join-Path $root "backend\data\sgc_marketing_tmp.lock.db"
    if (Test-Path $h2Lock) {
        Remove-Item $h2Lock -Force -ErrorAction SilentlyContinue
    }
}

Write-Host "Iniciando Backend Java 21 na porta 8080 $(if ($usePostgres) { '(modo PostgreSQL 18)' } else { '(modo banco local de rascunho H2)' })..." -ForegroundColor Cyan
Start-Process powershell -WorkingDirectory "$root\backend" -ArgumentList "-NoExit", "-Command", "mvn spring-boot:run"

Write-Host "Iniciando Frontend Next.js na porta 3000..." -ForegroundColor Cyan
Start-Process powershell -WorkingDirectory "$root\frontend" -ArgumentList "-NoExit", "-Command", "npm run dev"

Write-Host ""
Write-Host "Sistema sendo iniciado! Aguarde ~10 segundos e acesse:" -ForegroundColor Green
Write-Host "  http://localhost:3000/marketing/agenda-semanal" -ForegroundColor White
