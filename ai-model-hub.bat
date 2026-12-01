@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "PORT=8787"
if exist ".env" (
    for /f "usebackq eol=# tokens=1,* delims==" %%A in (".env") do (
        if /i "%%A"=="PORT" set "PORT=%%B"
    )
)
set "PORT=%PORT: =%"

set "PID="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%PORT% .*LISTENING"') do (
    if not "%%P"=="0" set "PID=%%P"
)

if /i "%~1"=="stop" goto :STOP
if /i "%~1"=="start" goto :START

if defined PID (
    goto :STOP
) else (
    goto :START
)

:START
if defined PID (
    echo [AI Model Hub] Dang chay san tren cong %PORT% ^(PID %PID%^).
    start "" "http://localhost:%PORT%"
    ping -n 3 127.0.0.1 >nul
    exit /b 0
)

if not exist "node_modules" (
    echo [AI Model Hub] Chua co node_modules, dang cai dat thu vien...
    call npm.cmd install --no-audit --no-fund
    if errorlevel 1 (
        echo [Loi] Cai dat that bai.
        pause
        exit /b 1
    )
)

if not exist "dist\index.html" (
    echo [AI Model Hub] Dang build giao dien lan dau...
    call npm.cmd run build
    if errorlevel 1 (
        echo [Loi] Build that bai.
        pause
        exit /b 1
    )
)

if not exist "data" mkdir "data"
if not exist "logs" mkdir "logs"
echo [AI Model Hub] Dang khoi dong server tren cong %PORT%...
start "AI Model Hub Server" cmd /c "chcp 65001 >nul & node server\index.mjs"

set "READY="
for /l %%I in (1,1,20) do (
    if not defined READY (
        ping -n 2 127.0.0.1 >nul
        for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%PORT% .*LISTENING"') do (
            if not "%%P"=="0" set "READY=1"
        )
    )
)

if defined READY (
    echo [AI Model Hub] Da chay tai http://localhost:%PORT%
    echo [Goi y] Chay lai file .bat nay lan nua de DUNG server.
    start "" "http://localhost:%PORT%"
    ping -n 3 127.0.0.1 >nul
) else (
    echo [Loi] Server khong khoi dong duoc. Hay kiem tra cua so "AI Model Hub Server" hoac thu muc logs\.
    pause
    exit /b 1
)
exit /b 0

:STOP
if not defined PID (
    echo [AI Model Hub] Server hien khong chay.
    ping -n 3 127.0.0.1 >nul
    exit /b 0
)
echo [AI Model Hub] Dang dung server ^(PID %PID%^)...
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%PORT% .*LISTENING"') do (
    if not "%%P"=="0" taskkill /PID %%P /T /F >nul 2>&1
)
echo [AI Model Hub] Da dung xong.
ping -n 3 127.0.0.1 >nul
exit /b 0
