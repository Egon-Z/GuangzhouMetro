@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0test.ps1"
set "test_result=%errorlevel%"
pause
exit /b %test_result%
