@echo off
rem One click: run one stress burst right now (60 s) against the node on this machine, then show the result.
cd /d "%~dp0"
set COGITO_DATA=%USERPROFILE%\cogito-data
node node_modules\tsx\dist\cli.mjs src\tools\traffic-bots.ts --burst-now
pause
