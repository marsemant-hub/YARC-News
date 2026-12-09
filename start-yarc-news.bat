@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo [YARC-News] Checking background service on http://localhost:3456 ...

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri 'http://127.0.0.1:3456/api/health'; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel% equ 0 (
    echo [YARC-News] Background service is already running.
) else (
    echo [YARC-News] Starting background auto-updater service...
    wscript.exe "%~dp0scripts\start-background.vbs"
    timeout /t 2 /nobreak >nul
)

start "" "http://localhost:3456"
echo [YARC-News] Opened http://localhost:3456 in your browser.
endlocal
