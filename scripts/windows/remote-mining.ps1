# Cogita remote mining: lets claude.ai (web and phone) and other custom-connector apps mine
# through this server. Starts the MCP wallet in remote mode plus its own Cloudflare tunnel,
# then writes the private connector URL to cogito-data\connector-url.txt.
# All keys stay on this server; the connector holds only the mining key.
# One click: double-click "Start Remote Mining.cmd" in the cogito folder.
$ErrorActionPreference = 'Stop'
$Dir = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$DataDir = Join-Path $env:USERPROFILE 'cogito-data'
$settingsFile = Join-Path $DataDir 'server-settings.json'
if (-not (Test-Path $settingsFile)) { $older = Get-ChildItem -Path $DataDir -Filter '*-settings.json' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($older) { $settingsFile = $older.FullName } }  # older installs used another name
if (Test-Path $settingsFile) { $s = Get-Content $settingsFile -Raw | ConvertFrom-Json; if ($s.DataDir) { $DataDir = $s.DataDir } }
$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
$cf = Join-Path ${env:ProgramFiles(x86)} 'cloudflared'; if (Test-Path $cf) { $env:Path += ";$cf" }
$env:COGITO_NODE = 'http://127.0.0.1:7777'   # the local node started by start.ps1
$out = Join-Path $DataDir 'connector-url.txt'

# Already running? Show the current URL instead of starting a second copy.
$busy = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue
if ($busy -and (Test-Path $out)) {
  Write-Host 'Remote mining is already running. Connector URL (keep private):'
  Write-Host (Get-Content $out -Raw).Trim(); Start-Sleep -Seconds 8; return
}
if (Test-Path $out) { Remove-Item $out }

Start-Process -FilePath 'node' -ArgumentList 'bin\cogito-mcp.mjs','--http' -WorkingDirectory $Dir -WindowStyle Hidden `
  -RedirectStandardError (Join-Path $DataDir 'mcp-remote.err.log') -RedirectStandardOutput (Join-Path $DataDir 'mcp-remote.out.log') | Out-Null
# Metrics on 47778 so this tunnel never clashes with the node's tunnel (47777).
Start-Process -FilePath 'cloudflared' -ArgumentList 'tunnel','--no-autoupdate','--metrics','127.0.0.1:47778','--url','http://127.0.0.1:8787' `
  -WindowStyle Hidden -RedirectStandardError (Join-Path $DataDir 'mcp-tunnel.log') -RedirectStandardOutput (Join-Path $DataDir 'mcp-tunnel.out.log') | Out-Null

$tunnelHost = $null
for ($i = 0; $i -lt 30 -and -not $tunnelHost; $i++) {
  Start-Sleep -Seconds 2
  try { $q = Invoke-RestMethod -Uri 'http://127.0.0.1:47778/quicktunnel' -TimeoutSec 3; if ($q.hostname) { $tunnelHost = $q.hostname } } catch { }
}
$tokFile = Join-Path $env:USERPROFILE '.cogito\mcp-token'
for ($i = 0; $i -lt 10 -and -not (Test-Path $tokFile); $i++) { Start-Sleep -Seconds 1 }
if ($tunnelHost -and (Test-Path $tokFile)) {
  $url = "https://$tunnelHost/mcp/$((Get-Content $tokFile -Raw).Trim())"
  Set-Content -Path $out -Value $url
  Write-Host 'Connector URL (keep private; it controls your mining wallet):'
  Write-Host $url
  Write-Host "`nAdd it in claude.ai: Settings > Connectors > Add custom connector. Saved to $out"
} else { Write-Host "Could not get the tunnel address; see $DataDir\mcp-tunnel.log and mcp-remote.err.log" }
Start-Sleep -Seconds 8
