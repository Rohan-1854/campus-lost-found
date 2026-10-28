@echo off
REM Double-click to print fresh keys for the live site. Save them in a password manager.
cd /d "%~dp0server"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)
node src\scripts\make-keys.js
pause
