[CmdletBinding()]
param(
    [switch]$SemBuild,
    [ValidatePattern('^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$')]
    [string]$Tag = 'p3',
    [ValidatePattern('^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$')]
    [string]$TagP1 = 'p1',
    [ValidatePattern('^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$')]
    [string]$TagP2 = 'p2'
)

$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$namespace = 'restaurante'
$appliedDeployments = New-Object 'System.Collections.Generic.List[string]'

function Invoke-Native {
    param([string]$Command, [string[]]$Arguments)
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command falhou (codigo $LASTEXITCODE)." }
}

function Apply-GeneratedConfigMap {
    param([string]$Name, [string]$Source)
    $manifest = & kubectl create configmap $Name -n $namespace "--from-file=$Source" --dry-run=client -o yaml
    if ($LASTEXITCODE -ne 0) { throw "Falha ao gerar ConfigMap $Name." }
    $manifest | & kubectl apply -f -
    if ($LASTEXITCODE -ne 0) { throw "Falha ao aplicar ConfigMap $Name." }
}

function Apply-ServiceManifest {
    param([string]$Name)
    $path = Join-Path $repo "k8s/$Name.yaml"
    if (-not (Test-Path -LiteralPath $path) -or
        -not (Select-String -LiteralPath $path -Pattern '^\s*kind\s*:' -Quiet)) {
        Write-Warning "Manifest $Name ausente ou placeholder; implantacao integrada permanece parcial."
        return
    }
    if ($Name -in @('pedidos', 'cardapio', 'gateway', 'cozinha', 'notificacoes')) {
        # Render the selected tag locally before applying, without modifying the manifest.
        $baseTag = if ($Name -eq 'pedidos') { 'p1' } elseif ($Name -in @('cozinha', 'notificacoes')) { 'p2' } else { 'p3' }
        $selectedTag = if ($baseTag -eq 'p1') { $TagP1 } elseif ($baseTag -eq 'p2') { $TagP2 } else { $Tag }
        $manifest = (Get-Content -LiteralPath $path -Raw).Replace(
            "image: restaurante/${Name}:$baseTag", "image: restaurante/${Name}:$selectedTag")
        $manifest | & kubectl apply -f -
        if ($LASTEXITCODE -ne 0) { throw "Falha ao aplicar $Name." }
        if (-not $SemBuild) {
            Invoke-Native kubectl @('rollout', 'restart', "deployment/$Name", '-n', $namespace)
        }
    } else {
        Invoke-Native kubectl @('apply', '-f', $path)
    }
    $appliedDeployments.Add($Name)
}

foreach ($command in @('kubectl', 'minikube')) {
    Get-Command $command -ErrorAction Stop | Out-Null
}
if (-not $SemBuild) { Get-Command docker -ErrorAction Stop | Out-Null }

$currentContext = & kubectl config current-context
if ($LASTEXITCODE -ne 0 -or $currentContext.Trim() -ne 'minikube') {
    throw 'Este roteiro exige o contexto minikube local. Confira kubectl config current-context antes de implantar.'
}

Push-Location $repo
try {
    Invoke-Native kubectl @('apply', '-f', 'k8s/namespace.yaml')
    $secret = & kubectl get secret restaurante-secrets -n $namespace --ignore-not-found -o name
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao consultar restaurante-secrets.' }
    if (-not $secret) { throw 'Execute scripts/preparar-secrets.ps1 antes da implantacao.' }

    Apply-GeneratedConfigMap 'postgres-bootstrap' (Join-Path $repo 'infra/postgres/bootstrap')
    Apply-GeneratedConfigMap 'rabbitmq-config' (Join-Path $repo 'infra/rabbitmq/rabbitmq.conf')
    foreach ($name in @('pedidos', 'cardapio', 'gateway', 'cozinha', 'notificacoes')) {
        $selectedTag = if ($name -eq 'pedidos') { $TagP1 } elseif ($name -in @('cozinha', 'notificacoes')) { $TagP2 } else { $Tag }
        $image = "restaurante/${name}:$selectedTag"
        if (-not $SemBuild) {
            Invoke-Native docker @('build', '-f', "services/$name/Dockerfile", '-t', $image, '.')
        }
        Invoke-Native minikube @('image', 'load', $image)
    }
    Invoke-Native kubectl @('apply', '-f', 'k8s/configmap.yaml')
    foreach ($name in @('postgres', 'rabbitmq')) {
        Invoke-Native kubectl @('apply', '-f', "k8s/$name.yaml")
    }
    foreach ($name in @('postgres', 'rabbitmq')) {
        Invoke-Native kubectl @('rollout', 'status', "deployment/$name", '-n', $namespace, '--timeout=180s')
    }
    foreach ($name in @('pedidos', 'cardapio', 'cozinha')) {
        Apply-ServiceManifest $name
    }
    foreach ($name in $appliedDeployments) {
        Invoke-Native kubectl @('rollout', 'status', "deployment/$name", '-n', $namespace, '--timeout=180s')
    }
    $appliedDeployments.Clear()
    foreach ($name in @('notificacoes', 'gateway')) {
        Apply-ServiceManifest $name
    }
    foreach ($name in $appliedDeployments) {
        Invoke-Native kubectl @('rollout', 'status', "deployment/$name", '-n', $namespace, '--timeout=180s')
    }
    Invoke-Native kubectl @('get', 'pods,svc,pvc', '-n', $namespace)
} finally {
    Pop-Location
}
