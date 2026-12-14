@echo off
cd /d "%~dp0"
echo Installing DEEP DIBO OS dependencies...
npm install
if errorlevel 1 (
  echo.
  echo Installation failed. Make sure Node.js 22.5+ and npm are installed.
  pause
  exit /b 1
)
echo.
echo Installation complete.
pause
