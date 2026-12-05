# =============================================================================
# Script de configuração inicial do banco temporário no PostgreSQL 18 local
# Lê o usuário e a senha definidos no seu arquivo local backend\.env (fora do Git)
# e cria o banco isolado 'sgc_marketing_tmp'.
# Você só precisa digitar a senha do usuário 'postgres' quando o psql pedir.
# =============================================================================

$psql = "C:\Program Files\PostgreSQL\18\bin\psql.exe"
if (-not (Test-Path $psql)) {
    Write-Host "PostgreSQL 18 não encontrado em $psql." -ForegroundColor Yellow
    exit 1
}

$envFile = "$PSScriptRoot\..\backend\.env"
if (-not (Test-Path $envFile)) {
    Write-Host "Arquivo backend\.env não encontrado. Copie backend\.env.example para backend\.env e defina DB_USERNAME e DB_PASSWORD." -ForegroundColor Red
    exit 1
}

$vars = @{}
Get-Content $envFile | ForEach-Object {
    if ($_ -match '^\s*([^#=]+?)\s*=\s*(.*)\s*$') {
        $vars[$matches[1]] = $matches[2]
    }
}

$dbUser = $vars["DB_USERNAME"]
$dbPass = $vars["DB_PASSWORD"]
$dbName = "sgc_marketing_tmp"

if ([string]::IsNullOrWhiteSpace($dbUser) -or [string]::IsNullOrWhiteSpace($dbPass)) {
    Write-Host "Defina DB_USERNAME e DB_PASSWORD no arquivo backend\.env antes de executar." -ForegroundColor Red
    exit 1
}

Write-Host "Conectando ao PostgreSQL 18 como 'postgres' para criar o banco '$dbName' (dono: '$dbUser')..." -ForegroundColor Cyan
& $psql -h localhost -U postgres `
    -v "db_user=$dbUser" `
    -v "db_pass=$dbPass" `
    -v "db_name=$dbName" `
    -f "$PSScriptRoot\..\backend\scripts\init_postgres_tmp_db.sql"

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "Pronto! Banco '$dbName' criado no PostgreSQL 18." -ForegroundColor Green
    Write-Host "Agora rode .\scripts\start-dev.ps1 para iniciar o sistema conectado ao PostgreSQL 18!" -ForegroundColor Green
} else {
    Write-Host "Não foi possível criar o banco automaticamente. Confira a senha do usuário 'postgres' e tente novamente." -ForegroundColor Red
}
