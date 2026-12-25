@echo off
setlocal
chcp 65001 >nul
title Equity Research Hub
cd /d "%~dp0"

set "PYTHON_CMD="
if exist ".venv\Scripts\python.exe" (
    set "PYTHON_CMD=.venv\Scripts\python.exe"
) else if exist "venv\Scripts\python.exe" (
    set "PYTHON_CMD=venv\Scripts\python.exe"
) else (
    where python >nul 2>&1
    if not errorlevel 1 (
        set "PYTHON_CMD=python"
    ) else (
        where py >nul 2>&1
        if not errorlevel 1 (
            set "PYTHON_CMD=py -3"
        )
    )
)

if not defined PYTHON_CMD (
    echo.
    echo [Error] Python executable not found. Please install Python 3 or activate your virtual environment.
    pause
    exit /b 1
)

echo Starting Equity Research Hub...
%PYTHON_CMD% start_app.py %*
set "EXIT_CODE=%errorlevel%"
if "%EXIT_CODE%"=="0" exit /b 0

echo.
echo Startup failed ^(exit code: %EXIT_CODE%^). Review the error above.
pause
exit /b %EXIT_CODE%
