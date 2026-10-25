@echo off
REM Double-click to wipe the local data and load fresh campus places and demo items, then start.
REM Close the running app window first.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)
call npm run reset-demo
pause
