$ErrorActionPreference = "Continue"

# Orquestrador externo: dispara a suite isolada de cada microsservico sem acoplar codigo ou bancos.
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
    $venvPy = "backend\$svc\.venv\Scripts\python.exe"
    if (Test-Path $venvPy) {
        & $venvPy -m pytest "backend\$svc\tests" -q
    } else {
        docker compose exec -T $svc pytest tests -q
    }

    if ($LASTEXITCODE -ne 0) {
        $falhas += $svc
    }
}

Write-Host "`n=== Resumo da Execucao ===" -ForegroundColor Cyan
if ($falhas.Count -eq 0) {
    Write-Host "Todos os microsservicos passaram nos testes!" -ForegroundColor Green
    exit 0
} else {
    Write-Host "Falha ou container parado em: $($falhas -join ', ')" -ForegroundColor Red
    exit 1
}
