@echo off
rem One click: stop the testnet here and pack it for the cloud server (see docs\CLOUD.md).
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\windows\export-for-cloud.ps1
pause
