@echo off
rem One click: start the 5 Cogita traffic bots (40 transfers each a day + 3 stress bursts a day).
rem The testnet supervisor starts them within 10 seconds and keeps them running, also after restarts.
if not exist "%USERPROFILE%\cogito-data" mkdir "%USERPROFILE%\cogito-data"
echo on> "%USERPROFILE%\cogito-data\traffic-bots.on"
echo Traffic bots switched ON. They start within 10 seconds.
echo Log: %USERPROFILE%\cogito-data\bots\traffic.log   Burst reports: ...\bots\bursts.jsonl
pause
