param(
    [Parameter(Mandatory = $true)][string] $ProofParent,
    [switch] $NoRestore
)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'This disposable LocalDB acceptance runner is Windows-only.' }
$parent = (Resolve-Path -LiteralPath $ProofParent -ErrorAction Stop).ProviderPath
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).ProviderPath
if (!(Test-Path -LiteralPath $parent -PathType Container)) { throw 'ProofParent must be an existing authorized folder.' }
$proof = Join-Path $parent ('provisioning-physical-pair-' + [Guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $proof) { throw 'The generated proof folder must not exist.' }
New-Item -ItemType Directory -Path $proof | Out-Null
Copy-Item -LiteralPath (Join-Path $repo 'deploy/sql/Install-TenantProvisioningBoundary.sql') -Destination $proof
$instance = 'NxProvPairQA' + [Guid]::NewGuid().ToString('N').Substring(0,10)
if ($instance -cnotmatch '^NxProvPairQA[a-f0-9]{10}$') { throw 'Caller cannot choose an instance.' }
$oldInstance = $env:NEXORA_PROVISIONING_PHYSICAL_LOCALDB
$oldProof = $env:NEXORA_PROVISIONING_PHYSICAL_ROOT
$owned = $false
try {
    sqllocaldb create $instance *> (Join-Path $proof 'owned-instance.log')
    if ($LASTEXITCODE -ne 0) { throw 'Failed to create disposable instance.' }
    $owned = $true
    sqllocaldb start $instance *>> (Join-Path $proof 'owned-instance.log')
    if ($LASTEXITCODE -ne 0) { throw 'Failed to start disposable instance.' }
    $env:NEXORA_PROVISIONING_PHYSICAL_LOCALDB = $instance
    $env:NEXORA_PROVISIONING_PHYSICAL_ROOT = $proof
    $arguments = @('test', (Join-Path $PSScriptRoot 'AIERP.Api.IntegrationTests.csproj'), '-m:1', '--filter',
      'FullyQualifiedName~ProvisioningPhysicalLocalAcceptanceTests', '--logger', 'console;verbosity=normal')
    if ($NoRestore) { $arguments += '--no-restore' }
    dotnet @arguments *> (Join-Path $proof 'physical-pair-run.log')
    if ($LASTEXITCODE -ne 0) { throw "Physical pair acceptance failed. See $proof." }
    if (-not (Select-String -LiteralPath (Join-Path $proof 'physical-pair-run.log') -SimpleMatch 'PROVISION_PAIR_ERP_STUDIO_BACKUP_RESTORE_READBACK_PASS')) {
        throw 'Missing positive physical restore marker; a skipped test is not a pass.'
    }
    Write-Output "Physical disposable pair acceptance: $proof"
} finally {
    $env:NEXORA_PROVISIONING_PHYSICAL_LOCALDB = $oldInstance
    $env:NEXORA_PROVISIONING_PHYSICAL_ROOT = $oldProof
    if ($owned) {
        sqllocaldb stop $instance -k *>> (Join-Path $proof 'owned-instance.log')
        sqllocaldb delete $instance *>> (Join-Path $proof 'owned-instance.log')
        if ($LASTEXITCODE -ne 0) { throw "Temporary owned LocalDB instance cleanup failed: $instance." }
    }
}
