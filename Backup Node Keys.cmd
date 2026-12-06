@echo off
rem One click: write a plain backup copy of the testnet's validator + faucet keys, e.g. to a USB stick.
rem The keys on this computer are encrypted for your Windows account only, so this backup is what
rem lets you restore the testnet after a reinstall or on another computer. Keep it offline.
cd /d "%~dp0"
set COGITO_DATA=%USERPROFILE%\cogito-data
set /p DEST=Folder to save the backup in (for example E:\): 
node node_modules\tsx\dist\cli.mjs src\tools\node-keys.ts export "%DEST%\cogito-node-keys-backup-%RANDOM%.json"
pause
