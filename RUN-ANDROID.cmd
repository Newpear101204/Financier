@echo off
setlocal
cd /d "%~dp0"
node scripts\android.mjs
if errorlevel 1 pause
