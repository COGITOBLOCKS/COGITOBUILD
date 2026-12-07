# Cogita Chain testnet validator node: one-click setup for Windows.
#
# Easiest: download "cogita-validator-windows.cmd" from https://cogitachain.com/validators and double-click it.
# Or paste into PowerShell:
#   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force; irm https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/validator/setup-windows.ps1 | iex
#
# What it does (run it again any time to update):
#   1. Installs Node.js and Git with winget if they are missing.
#   2. Downloads the open-source Cogita code to %USERPROFILE%\cogita-validator.
#   3. Runs a full copy of the chain that follows https://cogitachain.com and checks every block.
#   4. Creates this node's key (it can only sign heartbeats, never move coins) and shows it.
#   5. Starts the node now and at every log-in, and keeps the computer awake on mains power.
# Your wallet's recovery words are never needed here.

param(
  [string]$Peer = 'https://cogitachain.com',
  [string]$Dir = (Join-Path $env:USERPROFILE 'cogita-validator'),
  [string]$DataDir = (Join-Path $env:USERPROFILE 'cogita-validator-data'),
  [int]$Port = 7787
)

$ErrorActionPreference = 'Stop'
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
function Say($msg) { Write-Host "`n<Cogita validator> $msg" -ForegroundColor Magenta }
function Ok($msg) { Write-Host "  OK  $msg" -ForegroundColor Green }
function Warn($msg) { Write-Host "  !   $msg" -ForegroundColor Yellow }
function Refresh-Path { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }
function Have($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }

Say 'Setting up a Cogita Chain testnet validator node'

# ---- 1. tools ----
foreach ($t in @(@{ cmd = 'node'; id = 'OpenJS.NodeJS.LTS'; name = 'Node.js' }, @{ cmd = 'git'; id = 'Git.Git'; name = 'Git' })) {
  Refresh-Path
  if (Have $t.cmd) { Ok "$($t.name) already installed"; continue }
  if (-not (Have 'winget')) { throw "$($t.name) is missing and winget is not available. Install $($t.name) yourself, then run this again." }
  Say "Installing $($t.name)..."
  winget install --id $t.id -e --silent --accept-package-agreements --accept-source-agreements | Out-Host
  Refresh-Path
  if (-not (Have $t.cmd)) { throw "$($t.name) did not install. Close this window, open a new one and run the setup again." }
  Ok "$($t.name) installed"
}
$nodeMajor = [int]((node --version).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 20) { throw "Node.js $nodeMajor is too old; Cogita needs 20 or newer. Run: winget upgrade OpenJS.NodeJS.LTS" }

# ---- 2. code ----
$run = Join-Path $Dir 'scripts\validator\run-windows.ps1'
Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='node.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -and ($_.CommandLine -like '*run-windows.ps1*' -or $_.CommandLine -like "*$DataDir*") } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
# The node itself (node.exe) is found by the port it listens on.
try { Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue } } catch { }
if (Test-Path (Join-Path $Dir '.git')) {
  Say "Updating the code in $Dir"
  git -C $Dir pull --ff-only | Out-Host
} else {
  Say "Downloading the code to $Dir"
  git clone https://github.com/COGITOBLOCKS/COGITOBUILD $Dir | Out-Host
}
Push-Location $Dir
try { npm.cmd install --no-fund --no-audit | Out-Host } finally { Pop-Location }
Ok 'Code ready'

# ---- 3. settings ----
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
@{ Peer = $Peer; Dir = $Dir; DataDir = $DataDir; Port = $Port } | ConvertTo-Json | Set-Content -Path (Join-Path $DataDir 'validator-settings.json') -Encoding UTF8
Ok "Chain data lives in $DataDir"

try {
  powercfg /change standby-timeout-ac 0 | Out-Null
  powercfg /change hibernate-timeout-ac 0 | Out-Null
  Ok 'This computer stays awake while plugged in'
} catch { Warn "Could not change power settings. Set 'never sleep when plugged in' by hand." }

# ---- 4. start now and at every log-in ----
$taskName = 'Cogita Validator Node'
try {
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$run`""
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $opts = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $opts -Force | Out-Null
  Start-ScheduledTask -TaskName $taskName
  Ok "Starts automatically at log-in (Task Scheduler: '$taskName')"
} catch {
  $startup = [Environment]::GetFolderPath('Startup')
  Set-Content -Path (Join-Path $startup 'Cogita Validator Node.cmd') -Value "@echo off`r`npowershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$run`"`r`n" -Encoding ASCII
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$run`""
  Ok 'Starts automatically at log-in (Startup folder)'
}

# ---- 5. wait for the node, show the node key ----
Say 'Starting the node and syncing the chain (the first sync can take a few minutes)...'
$deadline = (Get-Date).AddSeconds(120)
$n = $null
while ((Get-Date) -lt $deadline) {
  try { $n = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/node" -TimeoutSec 3; break } catch { Start-Sleep -Seconds 2 }
}
if (-not $n) { Warn "The node did not answer yet. Check $DataDir\node.log and run this setup again."; return }
Ok "Node running, following $Peer (height $($n.height))"
$keyFile = Join-Path $DataDir 'validator-node-key.txt'
Write-Host ''
if ($n.linkedAccount) {
  Ok "Linked to your account. Status: $($n.status)"
} else {
  Write-Host '  YOUR NODE KEY (safe to share: it can only sign heartbeats, never move coins):' -ForegroundColor Cyan
  Write-Host ''
  Write-Host $n.nodePublicKey
  Write-Host ''
  try { Set-Clipboard -Value $n.nodePublicKey; Ok 'Copied to your clipboard.' } catch { }
  Write-Host "  Also saved in: $keyFile" -ForegroundColor Cyan
  Write-Host ''
  Write-Host '  Next: open https://cogitachain.com/mine -> Validator tab.' -ForegroundColor Cyan
  Write-Host '    1. Register as a validator (locks 50,000 testnet COGITA).' -ForegroundColor Cyan
  Write-Host '    2. Paste this node key and press "Link node".' -ForegroundColor Cyan
  Write-Host '  Your node then sends a heartbeat every 30 minutes and shows as online at https://cogitachain.com/validators' -ForegroundColor Cyan
}
Write-Host ''
Write-Host "  Check on it any time: http://127.0.0.1:$Port/api/node" -ForegroundColor Cyan
