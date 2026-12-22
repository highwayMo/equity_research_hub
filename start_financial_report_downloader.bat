@echo off
chcp 65001 >nul
title Financial Report Downloader
cd /d "%~dp0"

echo Starting Financial Report Downloader...
python start_app.py
if not errorlevel 1 exit /b 0

echo.
echo Startup failed. Review the error above.
pause
exit /b %errorlevel%
