# Cogita testnet: run the node and the public tunnel, and keep both running.
# Started at log-in by setup.ps1. Safe to run by hand: a second copy exits at once.
#
# Logs and state live in %USERPROFILE%\cogito-data:
#   node.log / node.err.log      the Cogita node
#   tunnel.log                   cloudflared
#   public-url.txt               the current public https address (your domain, or the free tunnel's)
#   bots\traffic.log             traffic bots, while traffic-bots.on exists (see "Start Traffic Bots.cmd")

$ErrorActionPreference = 'Stop'
$DataDir = Join-Path $env:USERPROFILE 'cogito-data'
$settingsFile = Join-Path $DataDir 'server-settings.json'
if (-not (Test-Path $settingsFile)) { $older = Get-ChildItem -Path $DataDir -Filter '*-settings.json' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($older) { $settingsFile = $older.FullName } }  # older installs used another name
$settings = if (Test-Path $settingsFile) { Get-Content $settingsFile -Raw | ConvertFrom-Json } else { $null }
$Dir = if ($settings -and $settings.Dir) { $settings.Dir } else { Join-Path $env:USERPROFILE 'cogito' }
if ($settings -and $settings.DataDir) { $DataDir = $settings.DataDir }
$TunnelToken = if ($settings -and $settings.TunnelToken) { $settings.TunnelToken } else { '' }
$PublicUrl = if ($settings -and $settings.PublicUrl) { $settings.PublicUrl } else { '' }
# With a public address and no token, Cloudflare's own Windows service carries the traffic: open no tunnel here.
$RunTunnel = [bool]($TunnelToken -or -not $PublicUrl)
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null

# One copy at a time.
$mutex = New-Object System.Threading.Mutex($false, 'Local\CogitoTestnetSupervisor')
if (-not $mutex.WaitOne(0)) { Write-Host 'Cogita testnet is already running.'; return }

$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$cfGuess = Join-Path ${env:ProgramFiles(x86)} 'cloudflared'
if (Test-Path $cfGuess) { $env:Path += ";$cfGuess" }

# The node listens only on this server; the outside world reaches it through the tunnel.
$env:COGITO_DATA = $DataDir
$env:COGITO_HOST = '127.0.0.1'
$env:COGITO_PORT = '7777'

$supLog = Join-Path $DataDir 'supervisor.log'
function Log($msg) { Add-Content -Path $supLog -Value "$(Get-Date -Format s) $msg" }
function Rotate($file) { if (Test-Path $file) { Move-Item -Force $file "$file.1" } }

function Start-Node {
  Rotate (Join-Path $DataDir 'node.log'); Rotate (Join-Path $DataDir 'node.err.log')
  Log 'starting node'
  Start-Process -FilePath 'node' -ArgumentList 'node_modules\tsx\dist\cli.mjs', 'src\node\server.ts' -WorkingDirectory $Dir `
    -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $DataDir 'node.log') -RedirectStandardError (Join-Path $DataDir 'node.err.log')
}

function Start-Tunnel {
  Rotate (Join-Path $DataDir 'tunnel.log')
  if ($PublicUrl) { Set-Content -Path (Join-Path $DataDir 'public-url.txt') -Value $PublicUrl }
  else { Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $DataDir 'public-url.txt') }
  $cfArgs = if ($TunnelToken) { @('tunnel', '--no-autoupdate', 'run', '--token', $TunnelToken) } else { @('tunnel', '--no-autoupdate', '--metrics', '127.0.0.1:47777', '--url', 'http://127.0.0.1:7777') }
  Log 'starting tunnel'
  # cloudflared writes its log (including the public address) to stderr.
  Start-Process -FilePath 'cloudflared' -ArgumentList $cfArgs -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $DataDir 'tunnel.out.log') -RedirectStandardError (Join-Path $DataDir 'tunnel.log')
}

function Start-Bots {
  Rotate (Join-Path $DataDir 'bots.out.log'); Rotate (Join-Path $DataDir 'bots.err.log')
  Log 'starting traffic bots'
  Start-Process -FilePath 'node' -ArgumentList 'node_modules\tsx\dist\cli.mjs', 'src\tools\traffic-bots.ts' -WorkingDirectory $Dir `
    -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $DataDir 'bots.out.log') -RedirectStandardError (Join-Path $DataDir 'bots.err.log')
}
$botsFlag = Join-Path $DataDir 'traffic-bots.on'
$bots = $null
$botsNext = Get-Date

$node = Start-Node
if ($RunTunnel) { $tunnel = Start-Tunnel } else {
  $tunnel = $null
  Set-Content -Path (Join-Path $DataDir 'public-url.txt') -Value $PublicUrl
  Log "public address $PublicUrl (Cloudflare tunnel service)"
}
$nodeFails = 0

while ($true) {
  Start-Sleep -Seconds 10

  # Record the free tunnel's public address once cloudflared prints it.
  $urlFile = Join-Path $DataDir 'public-url.txt'
  if ($RunTunnel -and -not $TunnelToken -and -not $PublicUrl -and -not (Test-Path $urlFile)) {
    $found = $null
    # cloudflared reports a free tunnel's hostname on its local metrics endpoint.
    try { $q = Invoke-RestMethod -Uri 'http://127.0.0.1:47777/quicktunnel' -TimeoutSec 3; if ($q.hostname) { $found = "https://$($q.hostname)" } } catch { }
    if (-not $found) {
      try {
        # Open with sharing, because cloudflared still has the log file open.
        $fs = [IO.File]::Open((Join-Path $DataDir 'tunnel.log'), 'Open', 'Read', 'ReadWrite')
        $sr = New-Object IO.StreamReader($fs); $txt = $sr.ReadToEnd(); $sr.Close()
        $m = [regex]::Match($txt, 'https://[a-z0-9-]+\.trycloudflare\.com')
        if ($m.Success) { $found = $m.Value }
      } catch { }
    }
    if ($found) { Set-Content -Path $urlFile -Value $found; Log "public address $found" }
  }

  if ($node.HasExited) {
    $nodeFails++
    Log "node exited (code $($node.ExitCode)); restart #$nodeFails"
    # Back off if it keeps failing (for example old chain data after a rule change: see node.err.log).
    Start-Sleep -Seconds ([Math]::Min(300, 10 * $nodeFails))
    $node = Start-Node
  } elseif ($nodeFails -gt 0 -and ((Get-Date) - $node.StartTime).TotalMinutes -gt 10) {
    $nodeFails = 0
  }

  # Traffic bots run while the flag file exists ("Start Traffic Bots.cmd" / "Stop Traffic Bots.cmd").
  $botsUp = $bots -and -not $bots.HasExited
  if ((Test-Path $botsFlag) -and -not $botsUp -and (Get-Date) -ge $botsNext) {
    if ($bots) { Log "traffic bots exited (code $($bots.ExitCode)); restarting" }
    $bots = Start-Bots
    $botsNext = (Get-Date).AddSeconds(60)
  } elseif (-not (Test-Path $botsFlag) -and $botsUp) {
    Log 'stopping traffic bots'
    Stop-Process -Id $bots.Id -Force -ErrorAction SilentlyContinue
    $bots = $null
  }

  if ($tunnel -and $tunnel.HasExited) {
    Log "tunnel exited (code $($tunnel.ExitCode)); restarting"
    Start-Sleep -Seconds 5
    $tunnel = Start-Tunnel
  }
}
