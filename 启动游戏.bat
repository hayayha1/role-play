@echo off
title Misty Manor - AI Sandbox
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install it from https://nodejs.org
  pause
  exit /b 1
)

if not exist node_modules (
  echo [1/2] First run: installing dependencies, please wait...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [ERROR] npm install failed. Check your network and retry.
    pause
    exit /b 1
  )
)

if not exist .env (
  copy .env.example .env >nul
  echo [INFO] Created .env - set LLM_API_KEY to enable AI narration. Game works without it.
)

echo.
echo  Starting Misty Manor...
echo  Game URL: http://localhost:5173
echo  Close this window to stop the game.
echo.

start "" cmd /c "%SystemRoot%\System32\timeout.exe /t 5 /nobreak >nul & start http://localhost:5173"
call npm run dev

echo.
echo Server stopped.
pause