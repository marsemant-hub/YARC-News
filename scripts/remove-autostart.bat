@echo off
chcp 65001 >nul
setlocal
set "LNK_PATH=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\YARC-News.lnk"
if exist "%LNK_PATH%" (
    del /f /q "%LNK_PATH%"
    echo [YARC-News] 已关闭开机自启。
) else (
    echo [YARC-News] 当前未开启开机自启。
)
pause
endlocal
