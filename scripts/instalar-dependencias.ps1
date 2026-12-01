param(
    [string]$PythonCommand = 'python'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$raizProjeto = Split-Path -Parent $PSScriptRoot

$versaoPython = & $PythonCommand -c 'import sys; print(sys.version_info.major * 100 + sys.version_info.minor)'
if ($LASTEXITCODE -ne 0 -or $versaoPython -ne '314') {
    throw 'Use Python 3.14; a versao validada esta em .python-version.'
}

foreach ($projeto in 'frontend', 'services/gateway', 'services/notificacoes') {
    Push-Location (Join-Path $raizProjeto $projeto)
    try {
        Write-Host "Instalando $projeto pelo lockfile..."
        & npm.cmd ci
        if ($LASTEXITCODE -ne 0) { throw "npm ci falhou em $projeto" }
    } finally {
        Pop-Location
    }
}

foreach ($servico in 'pedidos', 'cardapio', 'cozinha') {
    $diretorioServico = Join-Path $raizProjeto "services/$servico"
    $ambienteServico = Join-Path $diretorioServico '.venv'
    $pythonServico = Join-Path $ambienteServico 'Scripts/python.exe'
    if (-not (Test-Path -LiteralPath $pythonServico)) {
        & $PythonCommand -m venv $ambienteServico
        if ($LASTEXITCODE -ne 0) { throw "Falha ao criar ambiente de $servico" }
    }
    Write-Host "Instalando $servico pelo requirements.txt..."
    & $pythonServico -m pip install -r (Join-Path $diretorioServico 'requirements.txt')
    if ($LASTEXITCODE -ne 0) { throw "pip install falhou em $servico" }
    & $pythonServico -m pip check
    if ($LASTEXITCODE -ne 0) { throw "Dependencias inconsistentes em $servico" }
}

Push-Location (Join-Path $raizProjeto 'frontend')
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Build do frontend falhou' }
    & npm.cmd run lint
    if ($LASTEXITCODE -ne 0) { throw 'Lint do frontend falhou' }
} finally {
    Pop-Location
}
