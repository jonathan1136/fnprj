@echo off
setlocal
cd /d "%~dp0"
title Stop SecureExam

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-dev.ps1"
echo.
pause
endlocal
