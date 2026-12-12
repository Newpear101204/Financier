@echo off
setlocal
if not defined LOCALAPPDATA (
  echo Cannot locate the current user's npm cache. Nothing was deleted.
  pause
  exit /b 1
)
set "FINANCIER_NPM_CACHE=%LOCALAPPDATA%\npm-cache"
echo Cleaning npm package cache only:
echo %FINANCIER_NPM_CACHE%
echo Project files, node_modules, database and Gradle cache are not cleanup targets.
call npm cache clean --force --cache "%FINANCIER_NPM_CACHE%" --logs-max=0
if errorlevel 1 (
  echo npm cache cleanup failed. See the error above.
  pause
  exit /b 1
)
echo npm package cache cleanup completed successfully.
pause
