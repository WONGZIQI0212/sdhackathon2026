@echo off
cd /d "%~dp0"
set "PATH=%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin;%ProgramFiles%\Docker\Docker\resources\bin;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
 echo Node.js 24 is required.
 pause
 exit /b 1
)
where docker >nul 2>nul
if errorlevel 1 (
 echo Docker Desktop is required. Install and open Docker Desktop first.
 pause
 exit /b 1
)
docker compose up -d --wait --wait-timeout 60 db
if errorlevel 1 (
 echo Database startup failed. Check that Docker Desktop is running.
 pause
 exit /b 1
)
if not defined DATABASE_URL (
 if defined POSTGRES_PASSWORD (
  echo Set DATABASE_URL to match your custom PostgreSQL credentials before starting.
  pause
  exit /b 1
 )
 set "DATABASE_URL=postgresql://quietsense:quietsense-local-only@127.0.0.1:5432/quietsense"
)
if not exist "backend\node_modules\tsx" (
 call npm.cmd ci --prefix backend
 if errorlevel 1 (
  pause
  exit /b 1
 )
)
call npm.cmd run backend:migrate
if errorlevel 1 (
 pause
 exit /b 1
)
echo QuietSense PostgreSQL backend: http://127.0.0.1:8788
echo Existing project data is preserved. No automatic seed, import or reset is performed.
call npm.cmd run backend:start
pause
