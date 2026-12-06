@echo off
REM Double-click to run all automated tests against a real MongoDB on this computer.
REM Results are saved to test-results.txt in this folder.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)
call npm run test:local
pause
