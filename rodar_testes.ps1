# Salve em: scripts\testar-e2e.ps1
# Como rodar: .\scripts\testar-e2e.ps1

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

$falhasUnitarias = @()
$falhasE2E = @()

Write-Host "=== 1. Suites de testes dos microsservicos ===" -ForegroundColor Cyan

foreach ($svc in $servicos) {
    Write-Host "`n--- [$svc] ---" -ForegroundColor Yellow

    $running = docker compose ps --status running --services | Where-Object { $_ -eq $svc }
    if (-not $running) {
        Write-Host "Container '$svc' nao esta em execucao (running)." -ForegroundColor Red
        $falhasUnitarias += $svc
        continue
    }

    docker compose exec -T $svc sh -c "[ -d tests ]" | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Sem diretorio 'tests' em $svc — pulando pytest isolado." -ForegroundColor DarkGray
        continue
    }

    if ($svc -eq "ms-profissionais") {
        $absTests = (Resolve-Path "backend\ms-profissionais\tests").Path
        docker compose run --rm `
            -e TEST_DATABASE_URL="postgresql+psycopg://profissionais_user:profissionais_pass@profissionais-db:5432/profissionais_test" `
            -v "${absTests}:/app/tests:ro" `
            ms-profissionais sh -c "python -m pytest tests -p no:cacheprovider -q || (pip install -q pytest httpx && python -m pytest tests -p no:cacheprovider -q)"
    } else {
        docker compose exec -T $svc sh -c "python -m pytest tests -q"
    }

    if ($LASTEXITCODE -ne 0) {
        $falhasUnitarias += $svc
    }
}

Write-Host "`n=== 2. Teste ponta a ponta (HTTP / Gateway / Fluxo Paciente-Agenda) ===" -ForegroundColor Cyan

$gatewayUrl = "http://localhost:8000"
$frontendUrl = "http://localhost:5173"

# 2.1 Verifica se o frontend responde
try {
    $feResp = Invoke-WebRequest -Uri $frontendUrl -UseBasicParsing -TimeoutSec 5
    Write-Host "[OK] Frontend respondeu HTTP $($feResp.StatusCode)" -ForegroundColor Green
} catch {
    Write-Host "[ERRO] Frontend indisponivel em $frontendUrl" -ForegroundColor Red
    $falhasE2E += "frontend"
}

# 2.2 Verifica rotas de saude via gateway
$endpointsHealth = @(
    "$gatewayUrl/health",
    "$gatewayUrl/api/v1/pacientes/health",
    "$gatewayUrl/agendamentos/health"
)

foreach ($url in $endpointsHealth) {
    try {
        $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5
        Write-Host "[OK] $url -> $($r.StatusCode)" -ForegroundColor Green
    } catch {
        $code = $null
        if ($_.Exception.Response) {
            $code = [int]$_.Exception.Response.StatusCode
        }
        if (-not $code -or $code -ge 500) {
            Write-Host "[ERRO] $url -> HTTP $code" -ForegroundColor Red
            $falhasE2E += $url
        } else {
            Write-Host "[AVISO] $url -> HTTP $code" -ForegroundColor Yellow
        }
    }
}

# 2.3 Fluxo real autenticado: login do paciente -> /api/v1/pacientes/me -> /agendamentos
$emailPaciente = if ($env:E2E_PACIENTE_EMAIL) { $env:E2E_PACIENTE_EMAIL } else { "ruan@teste.com" }
$senhaPaciente = if ($env:E2E_PACIENTE_SENHA) { $env:E2E_PACIENTE_SENHA } else { "ruan123" }

try {
    $loginBody = @{ email = $emailPaciente; senha = $senhaPaciente } | ConvertTo-Json
    $loginResp = Invoke-RestMethod -Uri "$gatewayUrl/auth/login" -Method Post -ContentType "application/json" -Body $loginBody -TimeoutSec 8

    $token = $loginResp.access_token
    if (-not $token) { $token = $loginResp.token }
    if (-not $token) {
        throw "Token nao retornado em /auth/login."
    }

    $headers = @{ Authorization = "Bearer $token" }

    $meResp = Invoke-RestMethod -Uri "$gatewayUrl/api/v1/pacientes/me" -Method Get -Headers $headers -TimeoutSec 8
    $agResp = Invoke-RestMethod -Uri "$gatewayUrl/agendamentos" -Method Get -Headers $headers -TimeoutSec 8

    $listaAg = @($agResp)
    Write-Host "[OK] Login OK ($emailPaciente) | ficha id=$($meResp.id) | user_account_id=$($meResp.user_account_id) | agendamentos=$($listaAg.Count)" -ForegroundColor Green
} catch {
    Write-Host "[ERRO] Falha no fluxo autenticado do paciente ($emailPaciente): $($_.Exception.Message)" -ForegroundColor Red
    $falhasE2E += "fluxo-paciente-agendamentos"
}

Write-Host "`n=== Resumo Final ===" -ForegroundColor Cyan
if ($falhasUnitarias.Count -eq 0 -and $falhasE2E.Count -eq 0) {
    Write-Host "Tudo certo: suites e verificacoes ponta a ponta passaram!" -ForegroundColor Green
    exit 0
} else {
    if ($falhasUnitarias.Count -gt 0) {
        Write-Host "Falhas em suites/servicos: $($falhasUnitarias -join ', ')" -ForegroundColor Red
    }
    if ($falhasE2E.Count -gt 0) {
        Write-Host "Falhas em verificacoes E2E: $($falhasE2E -join ', ')" -ForegroundColor Red
    }
    exit 1
}