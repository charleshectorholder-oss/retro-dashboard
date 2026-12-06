@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or newer is required. Install Node.js, then run this file again.
  pause
  exit /b 1
)
for /f %%v in ('node -p "Number.parseInt(process.versions.node.split('.')[0],10)"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 22 (
  echo Node.js 22 or newer is required. Current version: 
  node --version
  pause
  exit /b 1
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo Installing Retro Dashboard dependencies. This requires an internet connection...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo Dependency installation failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
  if not exist "node_modules\electron\dist\electron.exe" (
    echo Electron did not finish installing. Check your network connection and rerun this launcher.
    pause
    exit /b 1
  )
)
call npm start
if errorlevel 1 pause
endlocal
