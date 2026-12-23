param(
    [Parameter(Mandatory = $true)][string] $ProofParent,
    [switch] $NoRestore
)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'This disposable LocalDB runner is Windows-only.' }
$parent = (Resolve-Path -LiteralPath $ProofParent).ProviderPath
if (!(Test-Path -LiteralPath $parent -PathType Container)) { throw 'ProofParent must be an existing authorized folder.' }
$proof = Join-Path $parent ('provisioning-startup-guard-' + [Guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $proof) { throw 'The generated proof folder must not exist.' }
New-Item -ItemType Directory -Path $proof | Out-Null
$instance = 'NxProvQA' + [Guid]::NewGuid().ToString('N').Substring(0,10)
if ($instance -cnotmatch '^NxProvQA[a-f0-9]{10}$') { throw 'Caller cannot choose an instance.' }
$oldInstance = $env:NEXORA_PROVISIONING_GUARD_LOCALDB
$owned = $false
try {
    sqllocaldb create $instance *> (Join-Path $proof 'owned-instance.log')
    if ($LASTEXITCODE -ne 0) { throw 'Failed to create disposable instance.' }
    $owned = $true
    sqllocaldb start $instance *>> (Join-Path $proof 'owned-instance.log')
    if ($LASTEXITCODE -ne 0) { throw 'Failed to start disposable instance.' }
    $env:NEXORA_PROVISIONING_GUARD_LOCALDB = $instance
    $arguments = @('test', (Join-Path $PSScriptRoot 'AIERP.Api.IntegrationTests.csproj'), '-m:1',
        '--filter', 'FullyQualifiedName~TenantProvisioningStartupGuardTests', '--logger', 'console;verbosity=normal')
    if ($NoRestore) { $arguments += '--no-restore' }
    $log = Join-Path $proof 'startup-guard.log'
    dotnet @arguments *> $log
    if ($LASTEXITCODE -ne 0) { throw "Startup guard failed. See $proof." }
    foreach ($marker in @(
        'PROVISION_GUARD_VALID_SIGNED_BOUNDARY_AND_NARROW_METADATA_PASS',
        'PROVISION_GUARD_PREVIOUS_BOUNDARY_UNREADY_QUEUE_UNCHANGED_PASS',
        'PROVISION_GUARD_UNSIGNED_MODULE_QUEUE_UNCHANGED_PASS',
        'PROVISION_GUARD_SIGNED_LEGACY_ABI_QUEUE_UNCHANGED_PASS',
        'PROVISION_GUARD_REINSTALL_SAME_CERT_RESTORES_READINESS_PASS',
        'PROVISION_GUARD_OVERPRIVILEGED_WORKER_QUEUE_UNCHANGED_PASS')) {
        if (-not (Select-String -LiteralPath $log -SimpleMatch $marker)) { throw "Missing proof marker: $marker" }
    }
    Write-Output "Owned startup guard acceptance: $proof"
} finally {
    $env:NEXORA_PROVISIONING_GUARD_LOCALDB = $oldInstance
    if ($owned) {
        sqllocaldb stop $instance -k *>> (Join-Path $proof 'owned-instance.log')
        sqllocaldb delete $instance *>> (Join-Path $proof 'owned-instance.log')
        if ($LASTEXITCODE -ne 0) { throw "Temporary LocalDB cleanup failed: $instance." }
    }
}
