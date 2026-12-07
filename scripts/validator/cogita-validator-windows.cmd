@echo off
rem Cogita Chain testnet validator node: double-click to install or update.
rem It downloads and runs scripts/validator/setup-windows.ps1 from the official GitHub repository.
echo Setting up your Cogita Chain validator node. This window shows each step.
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/validator/setup-windows.ps1 | iex"
echo.
pause
