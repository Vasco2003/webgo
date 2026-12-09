@echo off
chcp 65001 >nul
title WEbGO 发布

cd /d "%~dp0"

echo.
echo   WEbGO 一键发布
echo   ================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   [错误] 没找到 node，请先安装 Node.js
  echo.
  pause
  exit /b 1
)

node "scripts\publish.mjs"

echo.
pause
