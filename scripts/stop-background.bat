@echo off
chcp 65001 >nul
setlocal
echo [YARC-News] Stopping YARC-News background server...
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*YARC-News*server*index.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Write-Host ('Stopped PID ' + $_.ProcessId) }"
echo [YARC-News] Done.
pause
endlocal
