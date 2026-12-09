$ErrorActionPreference = "Continue"

$servicos = @(
    "api-gateway",
    "auth-service",
    "agendamento-service",
    "ms-profissionais",
    "pacientes-service",
    "prontuario-service",
    "documentos-service",
    "exercicios-service"
)

$falhas = @()

Write-Host "=== Executando suites isoladas de todos os 8 microsservicos ===" -ForegroundColor Cyan
foreach ($svc in $servicos) {
    Write-Host "`n--- [$svc] ---" -ForegroundColor Yellow
    if ($svc -eq "ms-profissionais") {
        $absTests = (Resolve-Path "backend\ms-profissionais\tests").Path
        docker compose run --rm -e TEST_DATABASE_URL="postgresql+psycopg://profissionais_user:profissionais_pass@profissionais-db:5432/profissionais_test" -v "${absTests}:/app/tests:ro" ms-profissionais sh -c "pip install -q pytest httpx && python -m pytest tests -p no:cacheprovider -q"
    } else {
        docker compose exec -T $svc python -m pytest tests -q
    }

    if ($LASTEXITCODE -ne 0) {
        $falhas += $svc
    }
}

Write-Host "`n=== Resumo da Execucao ===" -ForegroundColor Cyan
if ($falhas.Count -eq 0) {
    Write-Host "Todos os 8 microsservicos passaram nos testes!" -ForegroundColor Green
    exit 0
} else {
    Write-Host "Falha em: $($falhas -join ', ')" -ForegroundColor Red
    exit 1
}
