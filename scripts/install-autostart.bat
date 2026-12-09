@echo off
chcp 65001 >nul
setlocal
set "PROJECT_DIR=%~dp0.."
for %%I in ("%PROJECT_DIR%") do set "PROJECT_DIR=%%~fI"
set "VBS_PATH=%PROJECT_DIR%\scripts\start-background.vbs"
set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "LNK_PATH=%STARTUP_DIR%\YARC-News.lnk"

powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('%LNK_PATH%'); $s.TargetPath = 'wscript.exe'; $s.Arguments = '\"%VBS_PATH%\"'; $s.WorkingDirectory = '%PROJECT_DIR%'; $s.Description = 'YARC-News Global AI Radar Background Auto-Updater'; $s.Save()"

echo.
echo [YARC-News] 已成功开启开机后台静默自启！
echo 快捷方式位置: %LNK_PATH%
echo 以后每次开机后，平台会自动在后台静默定时抓取全球 AI 资讯，随时打开 http://localhost:3456 即可查看最新内容。
echo.
pause
endlocal
