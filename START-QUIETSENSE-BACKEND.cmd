@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Please install Node.js 24 or newer from https://nodejs.org.
 pause
 exit /b 1
)
if not exist "backend\node_modules\tsx" (
 call npm.cmd ci --prefix backend
 if errorlevel 1 (
  pause
  exit /b 1
 )
)
echo QuietSense development backend: http://127.0.0.1:8788
echo Original data/project.json is preserved. Default storage: runtime/backend.
call npm.cmd run backend:start
pause
