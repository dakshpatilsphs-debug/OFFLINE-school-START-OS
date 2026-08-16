@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

REM ============================================================
REM  Config: point these to your PocketBase install
REM ============================================================
set "PB_EXE=E:\pocketbase_0.39.10_windows_amd64\pocketbase.exe"
set "PB_DIR=E:\pocketbase_0.39.10_windows_amd64"
set "PB_PORT=8090"
set "PIDFILE=%TEMP%\pocketbase_%PB_PORT%.pid"

echo ============================================================
echo   School Management System - Start
echo   PocketBase: %PB_EXE%
echo   Site:       npm run dev
echo ============================================================
echo.

REM ---------- 1. Check if PocketBase is already running ----------
set "PORT_IN_USE=0"
netstat -ano | findstr /r "127.0.0.1:%PB_PORT% .*LISTENING" >nul 2>&1
if not errorlevel 1 set "PORT_IN_USE=1"

if "%PORT_IN_USE%"=="1" (
    echo [PocketBase] Already running on port %PB_PORT% -- skipping.
) else (
    echo [PocketBase] Not running. Launching in the background...
    call :StartPocketBase
)

REM ---------- 2. Wait for PocketBase to come up ----------
echo [PocketBase] Waiting for http://127.0.0.1:%PB_PORT% ...
set "READY="
for /L %%i in (1,1,20) do (
    netstat -ano | findstr /r "127.0.0.1:%PB_PORT% .*LISTENING" >nul 2>&1
    if not errorlevel 1 set "READY=1"
    if defined READY goto :ready
    >nul timeout /t 1 /nobreak
)
:ready
if defined READY (
    echo [PocketBase] Up and running at http://127.0.0.1:%PB_PORT%/
) else (
    echo [PocketBase] WARNING: not detected within 10s.
    echo   The site may show empty data until it runs.
    echo   Open http://127.0.0.1:%PB_PORT%/
)
echo.

REM ---------- 3. Start the site in the foreground ----------
echo [Site] Starting npm run dev  (press Ctrl+C to stop)...
echo.
call npm run dev
set "VITE_EXIT=%ERRORLEVEL%"

REM ---------- 4. Optional cleanup ----------
echo.
choice /C YN /M "Stop the background PocketBase too"
if errorlevel 2 goto :leave
call :StopPocketBase
:leave

exit /b %VITE_EXIT%

REM ============================================================
REM  Helpers  (PowerShell Start-Process = no cmd quote issues)
REM ============================================================
:StartPocketBase
if not exist "%PB_EXE%" (
    echo ERROR: PocketBase not found at "%PB_EXE%"
    echo   Edit PB_EXE / PB_DIR at the top of this file.
    exit /b 1
)
if not exist "%PB_DIR%" (
    echo ERROR: PocketBase directory not found at "%PB_DIR%"
    exit /b 1
)
if exist "%PIDFILE%" del "%PIDFILE%" >nul 2>&1
powershell -NoProfile -Command "$p = Start-Process -FilePath '%PB_EXE%' -ArgumentList 'serve','--http=127.0.0.1:%PB_PORT%' -WorkingDirectory '%PB_DIR%' -WindowStyle Hidden -PassThru; $p.Id | Out-File -FilePath '%PIDFILE%' -Encoding ascii"
if errorlevel 1 (
    echo ERROR: Failed to launch PocketBase. See window above.
)

REM sanity check
if not exist "%PIDFILE%" (
    powershell -NoProfile -Command "Start-Process -FilePath 'taskkill' -ArgumentList '/IM','pocketbase.exe','/F' -WindowStyle Hidden" >nul 2>&1
)
goto :eof

:StopPocketBase
if exist "%PIDFILE%" (
    for /f "usebackq tokens=1" %%p in ("%PIDFILE%") do (
        taskkill /PID %%p /F >nul 2>&1
    )
    del "%PIDFILE%" >nul 2>&1
)
REM fallback: kill whatever listens on the port
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r "127.0.0.1:%PB_PORT% .*LISTENING"') do (
    if not "%%p"=="0" taskkill /PID %%p /F >nul 2>&1
)
>nul timeout /t 1 /nobreak
echo PocketBase stopped.
goto :eof