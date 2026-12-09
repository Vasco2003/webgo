@echo off
chcp 65001 >nul
title WEbGO 管理台

cd /d "%~dp0.."

echo.
echo   WEbGO 管理台
echo   ================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   [错误] 没找到 node，请先安装 Node.js
  echo.
  pause
  exit /b 1
)

echo   正在启动服务...
echo.

node "scripts\serve.mjs"

echo.
echo   服务已停止。
pause
