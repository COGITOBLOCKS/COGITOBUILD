# Keeps the Cogita validator node running (started at log-in by setup-windows.ps1).
$ErrorActionPreference = 'Continue'
$DataDir = Join-Path $env:USERPROFILE 'cogita-validator-data'
$s = Get-Content (Join-Path $DataDir 'validator-settings.json') -Raw | ConvertFrom-Json
$env:COGITO_PEER = $s.Peer
$env:COGITO_DATA = $s.DataDir
$env:COGITO_PORT = [string]$s.Port
$env:COGITO_HOST = '127.0.0.1'
$mutex = New-Object System.Threading.Mutex($false, 'Local\CogitaValidatorNode')
if (-not $mutex.WaitOne(0)) { return }
Set-Location $s.Dir
while ($true) {
  Add-Content -Path (Join-Path $s.DataDir 'node.log') -Value "$(Get-Date -Format s) starting validator node"
  & npm.cmd run node *>> (Join-Path $s.DataDir 'node.log')
  Start-Sleep -Seconds 10
}
