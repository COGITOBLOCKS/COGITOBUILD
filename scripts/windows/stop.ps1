# Cogito testnet: stop the supervisor, the node and the tunnel started by start.ps1,
# plus remote mining (remote-mining.ps1) if it is running.
# Never touch Cloudflare's own Windows service (it carries your domain); only what start.ps1 started.
$servicePids = @(Get-CimInstance Win32_Service -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'cloudflared*' } | ForEach-Object { $_.ProcessId })
$procs = Get-CimInstance Win32_Process | Where-Object { $servicePids -notcontains $_.ProcessId } | Where-Object {
  ($_.Name -match 'powershell' -and $_.CommandLine -like '*scripts\windows\start.ps1*') -or
  ($_.Name -eq 'node.exe' -and $_.CommandLine -like '*src\node\server.ts*') -or
  ($_.Name -eq 'node.exe' -and $_.CommandLine -like '*src\tools\traffic-bots.ts*') -or
  ($_.Name -eq 'cloudflared.exe' -and $_.CommandLine -like '*127.0.0.1:7777*') -or
  ($_.Name -eq 'cloudflared.exe' -and $_.CommandLine -like '*tunnel*run --token*') -or
  ($_.Name -eq 'node.exe' -and $_.CommandLine -like '*cogito-mcp.mjs*--http*') -or
  ($_.Name -eq 'cloudflared.exe' -and $_.CommandLine -like '*127.0.0.1:8787*')
}
# Supervisor first, so it can't restart the others.
$procs | Sort-Object { if ($_.Name -match 'powershell') { 0 } else { 1 } } | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  Write-Host "stopped $($_.Name) ($($_.ProcessId))"
}
if (-not $procs) { Write-Host 'Cogito testnet was not running.' }
