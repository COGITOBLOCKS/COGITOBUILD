# Cogita testnet: is it running, what is the public address, and recent log lines.
$DataDir = Join-Path $env:USERPROFILE 'cogito-data'
$settingsFile = Join-Path $DataDir 'server-settings.json'
if (-not (Test-Path $settingsFile)) { $older = Get-ChildItem -Path $DataDir -Filter '*-settings.json' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($older) { $settingsFile = $older.FullName } }  # older installs used another name
if (Test-Path $settingsFile) { $s = Get-Content $settingsFile -Raw | ConvertFrom-Json; if ($s.DataDir) { $DataDir = $s.DataDir } }

Write-Host "`n<Cogita> testnet status" -ForegroundColor Magenta
try {
  $st = Invoke-RestMethod -Uri 'http://127.0.0.1:7777/api/status' -TimeoutSec 3
  Write-Host "  Node:     running | chain $($st.chainId) | height $($st.height) | miners live $($st.liveMiners) | mempool $($st.mempool)" -ForegroundColor Green
  if ($st.signing -like 'OpenSSL*') { Write-Host "  Signing:  $($st.signing) (hardened)" -ForegroundColor Green }
  elseif ($st.signing) { Write-Host "  Signing:  $($st.signing). Run setup again to upgrade Node.js to 24+ for hardened signing." -ForegroundColor Yellow }
} catch { Write-Host '  Node:     NOT answering on http://127.0.0.1:7777' -ForegroundColor Red }

$urlFile = Join-Path $DataDir 'public-url.txt'
if (Test-Path $urlFile) {
  $url = (Get-Content $urlFile -Raw).Trim()
  try { Invoke-RestMethod -Uri "$url/api/status" -TimeoutSec 8 | Out-Null; Write-Host "  Public:   $url (reachable)" -ForegroundColor Green }
  catch { Write-Host "  Public:   $url (not reachable yet; a new tunnel can take ~30 s)" -ForegroundColor Yellow }
} elseif ($s -and $s.TunnelToken) { Write-Host '  Public:   named Cloudflare tunnel (your own domain)' }
else { Write-Host '  Public:   no address yet (see tunnel.log)' -ForegroundColor Yellow }

$connFile = Join-Path $DataDir 'connector-url.txt'
$mcpUp = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue
if ($mcpUp -and (Test-Path $connFile)) { Write-Host "  Mining:   remote connector running (URL in $connFile; keep it private)" -ForegroundColor Green }
else { Write-Host '  Mining:   remote connector not running (double-click "Start Remote Mining.cmd" in the cogito folder)' -ForegroundColor Yellow }

$botsLog = Join-Path $DataDir 'bots\traffic.log'
if (Test-Path (Join-Path $DataDir 'traffic-bots.on')) {
  Write-Host '  Bots:     traffic bots ON (5 bots, 40 transfers each a day, 3 stress bursts a day)' -ForegroundColor Green
  if (Test-Path $botsLog) {
    $lastBurst = Select-String -Path $botsLog -Pattern 'BURST done' | Select-Object -Last 1
    if ($lastBurst) { Write-Host "  Last burst: $($lastBurst.Line)" }
    $sent = (Select-String -Path $botsLog -Pattern "^$(Get-Date -Format 'yyyy-MM-dd').* sent$").Count
    Write-Host "  Bot transfers today (UTC): $sent"
  }
} else { Write-Host '  Bots:     traffic bots off (double-click "Start Traffic Bots.cmd" to start)' }

foreach ($f in 'node.err.log', 'node.log', 'supervisor.log') {
  $p = Join-Path $DataDir $f
  if ((Test-Path $p) -and (Get-Item $p).Length -gt 0) { Write-Host "`n  --- last lines of $f ---"; Get-Content $p -Tail 5 | ForEach-Object { Write-Host "  $_" } }
}
if (Test-Path (Join-Path $DataDir 'keys.protected.json')) { Write-Host "`n  Keys:     encrypted for this Windows account (keys.protected.json). Backup: double-click 'Backup Node Keys.cmd'.`n" -ForegroundColor Green }
elseif (Test-Path (Join-Path $DataDir 'keys.json')) { Write-Host "`n  Keys:     keys.json is still plain text; it is encrypted automatically the next time the node starts.`n" -ForegroundColor Yellow }
