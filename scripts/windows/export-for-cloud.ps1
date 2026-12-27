# Cogita testnet: pack everything the cloud server needs into ONE file, so the chain continues there.
#   - stops the testnet on this computer (node, traffic bots, tunnel it started, remote mining)
#     and switches off its start-at-log-in task, so two validators never run at once
#   - exports the validator and faucet keys (they are locked to this Windows account, so the cloud
#     needs a plain copy; the cloud server encrypts them again on its first start)
#   - packs the chain, the browser miners' hosted keys (hub.json), the bots and your mining wallet
#     (%USERPROFILE%\.cogito) into Desktop\cogito-cloud-export.tgz
# Double-click "Export For Cloud.cmd" in the cogito folder. Guide: docs/CLOUD.md
$ErrorActionPreference = 'Stop'
$Dir = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$DataDir = Join-Path $env:USERPROFILE 'cogito-data'
$settingsFile = Join-Path $DataDir 'server-settings.json'
if (Test-Path $settingsFile) { $s = Get-Content $settingsFile -Raw | ConvertFrom-Json; if ($s.DataDir) { $DataDir = $s.DataDir } }
if (-not (Test-Path (Join-Path $DataDir 'genesis.json'))) { throw "No Cogita chain found in $DataDir." }
$out = Join-Path ([Environment]::GetFolderPath('Desktop')) 'cogito-cloud-export.tgz'
if (Test-Path $out) { throw "$out already exists. Move or delete it, then run this again." }

Write-Host "This stops the Cogita testnet on this computer and packs it for the cloud server." -ForegroundColor Yellow
Write-Host "The public site is down from now until the cloud server is running (usually 15-30 minutes)."
$ok = Read-Host 'Type YES to continue'
if ($ok -ne 'YES') { Write-Host 'Nothing changed.'; return }

# 1. Stop everything start.ps1 started, and keep it from coming back at the next log-in.
& (Join-Path $PSScriptRoot 'stop.ps1')
$task = Get-ScheduledTask -TaskName 'Cogito Testnet' -ErrorAction SilentlyContinue
if ($task) { Disable-ScheduledTask -TaskName 'Cogito Testnet' | Out-Null; Write-Host 'Switched off the "Cogito Testnet" start-at-log-in task.' }
Remove-Item (Join-Path $DataDir 'traffic-bots.on') -ErrorAction SilentlyContinue
# Cloudflare's own tunnel service: once the cloud server joins the same tunnel, a second connector here
# would send part of the visitors to this (stopped) computer. Switch it off (needs Administrator).
$cfSvc = Get-Service -Name 'cloudflared*' -ErrorAction SilentlyContinue
foreach ($svc in $cfSvc) {
  try {
    Stop-Service -Name $svc.Name -Force -ErrorAction Stop
    Set-Service -Name $svc.Name -StartupType Disabled -ErrorAction Stop
    Write-Host "Stopped and disabled the Cloudflare tunnel service ($($svc.Name))."
  } catch {
    Write-Host "Could not stop the Cloudflare tunnel service '$($svc.Name)' (it needs Administrator)." -ForegroundColor Yellow
    Write-Host "  Do it later in an Administrator Command Prompt:  sc stop $($svc.Name)  and  sc config $($svc.Name) start= disabled" -ForegroundColor Yellow
  }
}
Start-Sleep -Seconds 3
if (Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*src\node\server.ts*' }) { throw 'The node is still running. Close it and run this again.' }

# 2. A plain copy of the node keys, in a private temporary folder (never inside the data folder).
$tmp = Join-Path $env:TEMP ("cogito-export-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  $env:COGITO_DATA = $DataDir
  Push-Location $Dir
  node node_modules\tsx\dist\cli.mjs src\tools\node-keys.ts status
  $plainHere = Test-Path (Join-Path $DataDir 'keys.json')   # key protection switched off: already plain
  if (-not $plainHere) { node node_modules\tsx\dist\cli.mjs src\tools\node-keys.ts export (Join-Path $tmp 'keys.json') | Out-Null }
  Pop-Location
  if (-not $plainHere -and -not (Test-Path (Join-Path $tmp 'keys.json'))) { throw 'Could not export the node keys.' }

  # 3. One archive. Logs and the Windows-only encrypted key file stay behind.
  $tarArgs = @('-czf', $out, '-C', $DataDir, '--exclude', 'keys.protected.json', '--exclude', '*.log', '--exclude', '*.log.*', '.')
  if (-not $plainHere) { $tarArgs += @('-C', $tmp, 'keys.json') }
  $wallet = Join-Path $env:USERPROFILE '.cogito'
  if (Test-Path $wallet) { $tarArgs += @('-C', $env:USERPROFILE, '.cogito') }
  Write-Host 'Packing (a large chain takes a few minutes)...'
  & tar.exe @tarArgs
  if ($LASTEXITCODE -ne 0) { throw "tar failed ($LASTEXITCODE)" }
} finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}

$chainMb = [math]::Round((Get-Item (Join-Path $DataDir 'blocks.jsonl')).Length / 1MB)
$fileMb = [math]::Round((Get-Item $out).Length / 1MB)
$hash = (Get-FileHash $out -Algorithm SHA256).Hash.ToLower()
Write-Host ''
Write-Host "Done: $out ($fileMb MB; the chain itself is $chainMb MB)" -ForegroundColor Green
Write-Host "SHA-256: $hash"
if ($chainMb -gt 400) { Write-Host 'Machine type for the cloud server: e2-standard-2 (8 GB memory), the chain is large.' }
elseif ($chainMb -gt 150) { Write-Host 'Machine type for the cloud server: e2-medium (4 GB memory).' }
else { Write-Host 'Machine type for the cloud server: e2-medium (4 GB memory) is plenty; e2-small also works.' }
Write-Host ''
Write-Host 'This file holds the PLAIN validator and faucet keys. Upload it only to your cloud server,' -ForegroundColor Yellow
Write-Host 'and delete it (and empty the Recycle Bin) once the cloud server is running. Next: docs/CLOUD.md, step 6.' -ForegroundColor Yellow
