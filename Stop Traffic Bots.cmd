@echo off
rem One click: stop the Cogita traffic bots. The testnet itself keeps running.
del "%USERPROFILE%\cogito-data\traffic-bots.on" 2>nul
echo Traffic bots switched OFF. They stop within 10 seconds.
pause
