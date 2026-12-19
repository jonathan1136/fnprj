@echo off
setlocal
cd /d "%~dp0"
title SecureExam Launcher

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-dev.ps1"
if errorlevel 1 (
  echo.
  echo SecureExam could not be started. See the message above.
  pause
  exit /b 1
)

echo.
echo SecureExam is starting in a separate window.
echo Studio: http://localhost:5173
echo API:    http://localhost:4000
timeout /t 3 /nobreak >nul
endlocal
