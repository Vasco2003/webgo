@echo off
chcp 65001 >nul 2>&1
title WEbGO Publish
cd /d "%~dp0"

echo.
echo   WEbGO Publish
echo   ================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   [ERROR] Node.js not found. Install from https://nodejs.org
  echo.
  pause
  exit /b 1
)

node "scripts/publish.mjs"

echo.
pause
