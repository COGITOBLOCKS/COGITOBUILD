# Cogita testnet: one-time setup on a Windows server.
#
# Run in PowerShell (no admin needed for most steps):
#   irm https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/windows/setup.ps1 | iex
#
# What it does:
#   1. Installs Node.js LTS, Git and cloudflared with winget (skips what you already have).
#   2. Downloads Cogita to %USERPROFILE%\cogito (or updates it) and installs packages.
#   3. Keeps the chain data and SECRET validator keys in %USERPROFILE%\cogito-data (outside the code folder).
#   4. Stops the server sleeping while plugged in, including with the lid closed.
#   5. Starts the testnet now and at every log-in (Task Scheduler task "Cogita Testnet").
#
# Permanent address (your own domain), two ways:
#   a) Cloudflare already runs your named tunnel as a Windows service ("cloudflared service install"):
#        & ([scriptblock]::Create((irm https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/windows/setup.ps1))) -PublicUrl https://yourdomain
#      No free tunnel is opened; the service carries the traffic.
#   b) Let this script run the named tunnel itself: same command with -TunnelToken <token> (and -PublicUrl).
# Without either you get a free https://<random>.trycloudflare.com address that changes on every restart.
# Both settings are remembered, so running setup again later (to update) keeps them.

param(
  [string]$TunnelToken = '',
  [string]$PublicUrl = '',
  [string]$Dir = (Join-Path $env:USERPROFILE 'cogito'),
  [string]$DataDir = (Join-Path $env:USERPROFILE 'cogito-data')
)

$ErrorActionPreference = 'Stop'
# Windows blocks .ps1 scripts by default (npm itself is npm.ps1). Allow them for THIS window only;
# nothing is changed for the rest of the system, and it ends when the window closes.
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
function Say($msg) { Write-Host "`n<Cogita> $msg" -ForegroundColor Magenta }
function Ok($msg) { Write-Host "  OK  $msg" -ForegroundColor Green }
function Warn($msg) { Write-Host "  !   $msg" -ForegroundColor Yellow }
function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
function Have($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }

Say 'Cogita testnet setup'

# ---- 1. tools ----
if (-not (Have 'winget')) {
  throw 'winget is missing. Install "App Installer" from the Microsoft Store, then run this again.'
}
$tools = @(
  @{ cmd = 'node'; id = 'OpenJS.NodeJS.LTS'; name = 'Node.js' },
  @{ cmd = 'git'; id = 'Git.Git'; name = 'Git' },
  @{ cmd = 'cloudflared'; id = 'Cloudflare.cloudflared'; name = 'cloudflared' }
)
foreach ($t in $tools) {
  Refresh-Path
  if (Have $t.cmd) { Ok "$($t.name) already installed"; continue }
  Say "Installing $($t.name)..."
  winget install --id $t.id -e --silent --accept-package-agreements --accept-source-agreements | Out-Host
  Refresh-Path
  if (-not (Have $t.cmd)) {
    # cloudflared's winget package does not always update PATH: look in the usual place.
    $guess = Join-Path ${env:ProgramFiles(x86)} 'cloudflared\cloudflared.exe'
    if ($t.cmd -eq 'cloudflared' -and (Test-Path $guess)) { $env:Path += ";$(Split-Path $guess)" }
    elseif (-not (Have $t.cmd)) { throw "$($t.name) did not install. Close this window, open a new PowerShell and run setup again." }
  }
  Ok "$($t.name) installed"
}
$nodeMajor = [int]((node --version).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 20) { throw "Node.js $nodeMajor is too old; Cogita needs 20 or newer. Run: winget upgrade OpenJS.NodeJS.LTS" }
# Node 24+ has OpenSSL's ML-DSA built in, which signs blocks and faucet payments with code hardened
# against timing side channels (older Node falls back to pure JavaScript). Stop the testnet first, so
# the installer can replace node.exe; it is started again below.
if ($nodeMajor -lt 24) {
  Say "Upgrading Node.js $nodeMajor to the current LTS (hardened post-quantum signing)..."
  $stopScript = Join-Path $Dir 'scripts\windows\stop.ps1'
  if (Test-Path $stopScript) { & $stopScript | Out-Null }
  winget upgrade --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements | Out-Host
  Refresh-Path
  $nodeMajor = [int]((node --version).TrimStart('v').Split('.')[0])
  if ($nodeMajor -ge 24) { Ok "Node.js $nodeMajor installed" }
  else { Warn "Node.js is still $nodeMajor. Cogita works, but signs in pure JavaScript. Upgrade later with: winget upgrade OpenJS.NodeJS.LTS" }
}

# ---- 2. code ----
if (Test-Path (Join-Path $Dir '.git')) {
  Say "Updating Cogita in $Dir"
  # Git and npm report failure by exit code, which PowerShell does not stop on by itself, so every
  # step below checks it. Otherwise a failed update would quietly restart the old code.
  git -C $Dir fetch origin main | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'Could not download the latest code (git fetch failed). Check the internet connection, then run setup again.' }
  # npm install can rewrite package-lock.json on its own; that is not a change of yours.
  git -C $Dir checkout -- package-lock.json | Out-Null
  $edited = git -C $Dir status --porcelain --untracked-files=no
  if ($edited) {
    Write-Host ($edited -join "`n")
    throw "These files in $Dir were changed on this server, so setup did not overwrite them. Move your changes elsewhere, run: git -C `"$Dir`" checkout -- . and then run setup again."
  }
  # Match GitHub exactly, even if its history was rewritten (a plain pull refuses that). Chain data and
  # keys live in $DataDir, outside the code folder, so they are not touched. The previous code stays
  # reachable as the branch 'before-update'.
  git -C $Dir branch -f before-update HEAD | Out-Null
  git -C $Dir checkout -q -B main origin/main | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'Could not switch to the latest code. Run setup again; if it still fails, delete the cogito folder (not cogito-data) and run setup.' }
} else {
  Say "Downloading Cogita to $Dir"
  git clone https://github.com/COGITOBLOCKS/COGITOBUILD $Dir | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'Could not download Cogita (git clone failed). Check the internet connection, then run setup again.' }
}
Ok "Code is at $((git -C $Dir log -1 --format='%h, %cd' --date=short) -join '')"
Push-Location $Dir
try {
  npm.cmd install --no-fund --no-audit | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'npm install failed. Run setup again; the messages above say what went wrong.' }
} finally { Pop-Location }
Ok 'Cogita code ready'

# The Dovetail and private-pool programs: from version 0.7.0 the node does not start without them.
$cargo = Join-Path $env:USERPROFILE '.cargo\bin\cargo.exe'
Refresh-Path
if (Have 'cargo') { $cargo = 'cargo' }
elseif (-not (Test-Path $cargo)) {
  if (-not (Have 'winget')) { throw 'Rust is missing and winget is not available. Install Rust from https://rustup.rs, then run setup again.' }
  Say 'Installing the C++ build tools and Rust (a large download, only once)'
  winget install --id Microsoft.VisualStudio.2022.BuildTools -e --silent --accept-package-agreements --accept-source-agreements --override '--quiet --wait --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended' | Out-Host
  winget install --id Rustlang.Rustup -e --silent --accept-package-agreements --accept-source-agreements | Out-Host
  Refresh-Path
  if (Have 'cargo') { $cargo = 'cargo' } elseif (-not (Test-Path $cargo)) { throw 'Rust did not install. Open a new PowerShell window and run setup again.' }
}
Say 'Building the Dovetail and private-pool programs (the first build takes several minutes)'
Push-Location $Dir
try {
  & $cargo build --release --manifest-path native\dovetail\Cargo.toml | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'The Dovetail program did not build. Run setup again; the messages above say what went wrong.' }
  & $cargo build --release --manifest-path native\private\Cargo.toml | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'The private-pool program did not build. Run setup again; the messages above say what went wrong.' }
} finally { Pop-Location }
Ok 'Dovetail and private-pool programs built'

# The home page is built from website/. If the build fails the node keeps the classic home page.
$web = Join-Path $Dir 'website'
if (Test-Path (Join-Path $web 'package.json')) {
  Say 'Building the website'
  Push-Location $web
  try {
    npm.cmd ci --no-fund --no-audit | Out-Host
    npm.cmd run build | Out-Host
    if (Test-Path (Join-Path $web 'dist\index.html')) { Ok 'Website built (new home page at /, classic at /classic)' }
    else { Warn 'Website build did not finish. The classic home page stays at /.' }
  } catch { Warn "Website build failed ($($_.Exception.Message)). The classic home page stays at /." }
  finally { Pop-Location }
}

# ---- 3. data folder (holds SECRET validator + faucet keys) ----
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
Ok "Chain data and keys will live in $DataDir"
# Keep a token or public address from an earlier run unless new ones are given.
$old = $null
# server-settings.json first, then any settings file an older install wrote under another name.
$candidates = @(Join-Path $DataDir 'server-settings.json') + @(Get-ChildItem -Path $DataDir -Filter '*-settings.json' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
foreach ($p in $candidates) {
  if (-not $old -and (Test-Path $p)) { try { $old = Get-Content $p -Raw | ConvertFrom-Json } catch { } }
}
if (-not $TunnelToken -and $old -and $old.TunnelToken) { $TunnelToken = $old.TunnelToken }
if (-not $PublicUrl -and $old -and $old.PublicUrl) { $PublicUrl = $old.PublicUrl }
$PublicUrl = $PublicUrl.TrimEnd('/')
if ($PublicUrl -and $PublicUrl -notmatch '^https?://') { $PublicUrl = "https://$PublicUrl" }
$cfService = Get-Service -Name 'cloudflared*' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($cfService -and -not $PublicUrl -and -not $TunnelToken) {
  Warn "A Cloudflare tunnel service is installed. Run setup with -PublicUrl https://yourdomain so no free tunnel is opened."
}
$settings = @{ TunnelToken = $TunnelToken; PublicUrl = $PublicUrl; Dir = $Dir; DataDir = $DataDir } | ConvertTo-Json
Set-Content -Path (Join-Path $DataDir 'server-settings.json') -Value $settings -Encoding UTF8

# ---- 4. never sleep on mains power ----
Say 'Keeping the server awake while plugged in'
try {
  powercfg /change standby-timeout-ac 0 | Out-Null
  powercfg /change hibernate-timeout-ac 0 | Out-Null
  # Lid closed on mains power: do nothing (0).
  powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0 | Out-Null
  powercfg /setactive SCHEME_CURRENT | Out-Null
  Ok 'Sleep and hibernate off on mains power; closing the lid does nothing'
} catch { Warn "Could not change power settings ($($_.Exception.Message)). Set 'never sleep when plugged in' by hand." }

# ---- 5. start now and at every log-in ----
$start = Join-Path $Dir 'scripts\windows\start.ps1'
# Re-running setup is also how you update: stop the old copy so the new code starts.
& (Join-Path $Dir 'scripts\windows\stop.ps1') | Out-Null
$taskName = 'Cogito Testnet'
try {
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$start`""
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $opts = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $opts -Force | Out-Null
  Ok "Auto-start registered (Task Scheduler: '$taskName')"
  Start-ScheduledTask -TaskName $taskName
} catch {
  # Some Windows setups need admin rights for Task Scheduler: use the Startup folder instead.
  $startup = [Environment]::GetFolderPath('Startup')
  $cmd = "@echo off`r`npowershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$start`"`r`n"
  Set-Content -Path (Join-Path $startup 'Cogito Testnet.cmd') -Value $cmd -Encoding ASCII
  Ok "Auto-start added to your Startup folder"
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$start`""
}

# ---- wait for the node and the public address ----
Say 'Starting the node and the public tunnel (up to 60 s)...'
$urlFile = Join-Path $DataDir 'public-url.txt'
$deadline = (Get-Date).AddSeconds(60)
$up = $false
while ((Get-Date) -lt $deadline) {
  try { $s = Invoke-RestMethod -Uri 'http://127.0.0.1:7777/api/status' -TimeoutSec 3; $up = $true } catch { }
  if ($up -and ((Test-Path $urlFile) -or $TunnelToken -or $PublicUrl)) { break }
  Start-Sleep -Seconds 2
}
if (-not $up) { Warn "The node did not answer yet. Check $DataDir\node.log, or run: powershell -ExecutionPolicy Bypass -File `"$Dir\scripts\windows\status.ps1`""; return }
Ok "Node running: chain $($s.chainId), height $($s.height)"
Write-Host ''
Write-Host '  Website on this server:   http://127.0.0.1:7777  (explorer: /scan, points: /points)' -ForegroundColor Cyan
if ($PublicUrl) {
  Write-Host "  Public testnet address:    $PublicUrl  (permanent)" -ForegroundColor Cyan
  if (-not $TunnelToken -and -not $cfService) { Warn 'No Cloudflare tunnel service found on this machine. Install it from your Cloudflare dashboard (Tunnels -> your tunnel), or run setup with -TunnelToken.' }
} elseif (Test-Path $urlFile) {
  $url = (Get-Content $urlFile -Raw).Trim()
  Write-Host "  Public testnet address:    $url" -ForegroundColor Cyan
  if (-not $TunnelToken) { Warn 'This free address changes when the server restarts. For a permanent one, use -PublicUrl or -TunnelToken (see the top of this script).' }
}
Write-Host ''
Warn 'The validator and faucet keys are encrypted for your Windows account (keys.protected.json).'
Warn 'Make an offline backup: double-click "Backup Node Keys.cmd" in the cogito folder and save it to a USB stick.'
Write-Host '  Mine from claude.ai on your phone: double-click "Start Remote Mining.cmd" in' "$Dir"
Write-Host '  Check any time:  powershell -ExecutionPolicy Bypass -File' "`"$Dir\scripts\windows\status.ps1`""
