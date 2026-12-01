[CmdletBinding()]
param(
    [ValidatePattern('^[a-z0-9]([-a-z0-9]*[a-z0-9])?$')]
    [string]$Namespace = 'restaurante',
    [switch]$Forcar,
    [Security.SecureString]$PostgresPassword,
    [Security.SecureString]$PedidosDbPassword,
    [Security.SecureString]$CardapioDbPassword,
    [Security.SecureString]$CozinhaDbPassword,
    [Security.SecureString]$RabbitmqPassword,
    [string]$RabbitmqUser = 'restaurante'
)

$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))

function New-RandomSecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Convert-PrivateText {
    param([Security.SecureString]$Value)
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

function Get-Password {
    param([Security.SecureString]$Value)
    if ($null -eq $Value) { return New-RandomSecret }
    $plain = Convert-PrivateText $Value
    if ([string]::IsNullOrWhiteSpace($plain) -or $plain -match '[\r\n\x00]' -or $plain -ne $plain.Trim()) {
        throw 'Credencial vazia, com caracteres de controle ou espacos nas extremidades.'
    }
    return $plain
}

function Read-PrivateText {
    param([string]$Prompt)
    $secure = Read-Host $Prompt -AsSecureString
    try { return Convert-PrivateText $secure } finally { $secure.Dispose() }
}

function New-BcryptHash {
    param([string]$Password)
    if ([string]::IsNullOrEmpty($Password) -or [Text.Encoding]::UTF8.GetByteCount($Password) -gt 72 -or
        $Password.Contains([char]0)) {
        throw 'A senha de usuario deve conter entre 1 e 72 bytes UTF-8, sem NUL.'
    }
    # The password is passed in the child environment, never in process arguments.
    $oldPassword = [Environment]::GetEnvironmentVariable('P3_BCRYPT_PASSWORD', 'Process')
    $oldPackage = [Environment]::GetEnvironmentVariable('P3_GATEWAY_PACKAGE', 'Process')
    try {
        $env:P3_BCRYPT_PASSWORD = $Password
        $env:P3_GATEWAY_PACKAGE = Join-Path $repo 'services/gateway/package.json'
        # Single quotes inside JavaScript also survive legacy PowerShell native quoting.
        $code = @'
const {createRequire}=require('node:module'); const req=createRequire(process.env.P3_GATEWAY_PACKAGE); req('bcrypt').hash(process.env.P3_BCRYPT_PASSWORD,12).then(h=>process.stdout.write(h)).catch(()=>process.exit(1));
'@
        $hash = & node -e $code 2>$null
        if ($LASTEXITCODE -ne 0 -or $hash -notmatch '^\$2[aby]\$12\$[./A-Za-z0-9]{53}$') {
            throw 'Falha no bcrypt; confira node e services/gateway/node_modules.'
        }
        return $hash
    } finally {
        [Environment]::SetEnvironmentVariable('P3_BCRYPT_PASSWORD', $oldPassword, 'Process')
        [Environment]::SetEnvironmentVariable('P3_GATEWAY_PACKAGE', $oldPackage, 'Process')
    }
}

Get-Command kubectl -ErrorAction Stop | Out-Null
$existingSecret = & kubectl get secret restaurante-secrets -n $Namespace --ignore-not-found -o name
if ($LASTEXITCODE -ne 0) { throw 'Falha ao consultar restaurante-secrets.' }
if ($existingSecret -and -not $Forcar) {
    Write-Host "Secret restaurante-secrets existente no namespace $Namespace; reutilizando sem alterar credenciais. Use -Forcar apenas para rotacao coordenada."
    exit 0
}
$pvc = @()
foreach ($pvcName in @('postgres-data', 'rabbitmq-data')) {
    $result = & kubectl get pvc $pvcName -n $Namespace --ignore-not-found -o name
    if ($LASTEXITCODE -ne 0) { throw "Falha ao consultar PVC $pvcName." }
    if ($result) { $pvc += $result }
}
if ($pvc -and -not $Forcar) {
    throw "PVC existente ($($pvc -join ', ')) sem Secret restaurante-secrets. Restaure o Secret original ou use -Forcar apenas para rotacao coordenada de credenciais."
}
if ($pvc -and $Forcar) {
    Write-Warning 'O bootstrap nao roda novamente em PVC inicializado. Atualize as senhas dos roles no banco antes de reiniciar os servicos.'
}
if ($existingSecret -and $Forcar) {
    Write-Warning 'O Secret sera substituido. Credenciais persistidas no RabbitMQ tambem exigem rotacao coordenada.'
}

Get-Command node -ErrorAction Stop | Out-Null
if (-not (Test-Path (Join-Path $repo 'services/gateway/node_modules/bcrypt'))) {
    throw 'bcrypt deve estar instalado previamente em services/gateway/node_modules.'
}
if ([string]::IsNullOrWhiteSpace($RabbitmqUser) -or $RabbitmqUser -match '[\r\n\x00]' -or
    $RabbitmqUser -ne $RabbitmqUser.Trim() -or $RabbitmqUser.StartsWith('#')) {
    throw 'Usuario RabbitMQ invalido para arquivo de ambiente.'
}

$values = [ordered]@{
    POSTGRES_PASSWORD = Get-Password $PostgresPassword
    PEDIDOS_DB_PASSWORD = Get-Password $PedidosDbPassword
    CARDAPIO_DB_PASSWORD = Get-Password $CardapioDbPassword
    COZINHA_DB_PASSWORD = Get-Password $CozinhaDbPassword
    RABBITMQ_DEFAULT_USER = $RabbitmqUser
    RABBITMQ_DEFAULT_PASS = Get-Password $RabbitmqPassword
    JWT_SECRET = New-RandomSecret
    INTERNAL_SERVICE_TOKEN = New-RandomSecret
}
while ($values.INTERNAL_SERVICE_TOKEN -eq $values.JWT_SECRET) {
    $values.INTERNAL_SERVICE_TOKEN = New-RandomSecret
}
foreach ($name in @('pedidos', 'cardapio', 'cozinha')) {
    $key = $name.ToUpperInvariant() + '_DB_PASSWORD'
    $password = [Uri]::EscapeDataString($values[$key])
    $values[$name.ToUpperInvariant() + '_DATABASE_URL'] = 'postgresql://{0}:{1}@postgres:5432/{0}' -f $name, $password
}
$values.AMQP_URL = 'amqp://{0}:{1}@rabbitmq:5672/%2F' -f [Uri]::EscapeDataString($RabbitmqUser), [Uri]::EscapeDataString($values.RABBITMQ_DEFAULT_PASS)

$users = @()
$logins = @()
# Stable seed identities, in order: garcom1, garcom2, cozinha, gerente.
$seedIds = @(
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000003',
    '00000000-0000-4000-8000-000000000004'
)
$index = 0
foreach ($role in @('garcom', 'garcom', 'cozinha', 'gerente')) {
    $index++
    $login = (Read-PrivateText "Login do usuario $index ($role)").Trim()
    if ([string]::IsNullOrWhiteSpace($login) -or $logins -ccontains $login -or $login -match '[\r\n\x00]') {
        throw 'Login vazio, duplicado ou invalido.'
    }
    $logins += $login
    $password = Read-PrivateText "Senha do usuario $index ($role)"
    try { $hash = New-BcryptHash $password } finally { $password = $null }
    $users += [ordered]@{ id = $seedIds[$index - 1]; login = $login; senhaHash = $hash; role = $role }
}
$values.AUTH_USERS_JSON = ConvertTo-Json -InputObject @($users) -Depth 4 -Compress

$tempDir = $null
$previousEncoding = $OutputEncoding
$previousConsoleEncoding = [Console]::OutputEncoding
try {
    $OutputEncoding = New-Object Text.UTF8Encoding $false
    [Console]::OutputEncoding = $OutputEncoding
    $tempDir = Join-Path ([IO.Path]::GetTempPath()) ('restaurante-secrets-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tempDir | Out-Null
    $envFile = Join-Path $tempDir 'secret.env'
    $lines = foreach ($entry in $values.GetEnumerator()) { '{0}={1}' -f $entry.Key, $entry.Value }
    [IO.File]::WriteAllLines($envFile, [string[]]$lines, (New-Object Text.UTF8Encoding $false))
    # Capture the first exit code before piping, so failures on either side stop execution.
    $manifest = & kubectl create secret generic restaurante-secrets -n $Namespace "--from-env-file=$envFile" --dry-run=client -o yaml 2>$null
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar o Secret.' }
    $manifest | & kubectl apply -f - 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao aplicar o Secret.' }
    Write-Host "Secret restaurante-secrets aplicado no namespace $Namespace."
} finally {
    $OutputEncoding = $previousEncoding
    [Console]::OutputEncoding = $previousConsoleEncoding
    $manifest = $null
    $lines = $null
    $values = $null
    if ($tempDir -and (Test-Path -LiteralPath $tempDir)) {
        # Delete only this invocation's verified, absolute temporary directory.
        $resolved = [IO.Path]::GetFullPath($tempDir)
        $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
        if (-not $resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -or
            [IO.Path]::GetFileName($resolved) -notmatch '^restaurante-secrets-[0-9a-f]{32}$') {
            throw 'Caminho temporario inesperado; limpeza recusada.'
        }
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
