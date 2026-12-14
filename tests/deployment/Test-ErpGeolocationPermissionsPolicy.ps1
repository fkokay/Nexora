
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$erp = Get-Content -LiteralPath (Join-Path $root 'deploy/docker/erp-web.nginx.conf') -Raw
$studio = Get-Content -LiteralPath (Join-Path $root 'deploy/docker/Caddyfile') -Raw

$erpPolicies = [regex]::Matches($erp, '(?m)^\s*add_header\s+Permissions-Policy\s+"([^"]+)"\s+always\s*;')
if ($erpPolicies.Count -ne 1 -or $erpPolicies[0].Groups[1].Value -cne 'camera=(), microphone=(), geolocation=(self)') {
    throw 'ERP Web must permit location only for its own origin, and deny camera and microphone.'
}

$studioPolicies = [regex]::Matches($studio, '(?m)^\s*Permissions-Policy\s+([^\r\n]+)\r?$')
if ($studioPolicies.Count -ne 1 -or $studioPolicies[0].Groups[1].Value.Trim() -cne 'camera=(), microphone=(), geolocation=()') {
    throw 'The Studio proxy must keep location, camera, and microphone disabled.'
}

Write-Output 'PASS: ERP location is same-origin only; camera, microphone and Studio location remain restricted.'
