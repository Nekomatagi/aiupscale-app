# AiUpScale update guard. Started by the app right before it swaps in a new version.
# The new version must pass its own check and write update-ok.json (with its version) within $Wait seconds.
# If it doesn't (it crashed, or its page never loaded), this puts the previous version back and starts it again.
param([Parameter(Mandatory = $true)][string]$AppDir, [Parameter(Mandatory = $true)][string]$Want, [int]$Wait = 120)
$ErrorActionPreference = 'SilentlyContinue'
$ok   = Join-Path $AppDir 'update-ok.json'
$prev = Join-Path $AppDir 'resources.neu.prev'
$res  = Join-Path $AppDir 'resources.neu'
$log  = Join-Path $AppDir 'update.log'
function L([string]$m) { Add-Content -Path $log -Value ('[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) }

L "guard: waiting up to $Wait s for $Want to pass its check"
$end = (Get-Date).AddSeconds($Wait)
while ((Get-Date) -lt $end) {
  if (Test-Path $ok) {
    try { $j = Get-Content $ok -Raw | ConvertFrom-Json; if ($j.version -eq $Want) { L "guard: $Want passed its check"; exit 0 } } catch {}
  }
  Start-Sleep -Seconds 2
}

L "guard: $Want did not pass its check in $Wait s - going back to the previous version"
Get-Process -Name 'AiUpScale' | Where-Object { $_.Path -and $_.Path.StartsWith($AppDir, [System.StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force
Start-Sleep -Seconds 1
if (Test-Path $prev) { Copy-Item $prev $res -Force; L 'guard: previous version restored' } else { L 'guard: no previous version found' }
Set-Content -Path (Join-Path $AppDir 'update-failed.json') -Value (@{ version = $Want; at = (Get-Date -Format s) } | ConvertTo-Json -Compress)
Start-Process -FilePath (Join-Path $AppDir 'AiUpScale.exe') -WorkingDirectory $AppDir
