@echo off
title KinoMind AI Server

cd /d "%~dp0"

if not exist "venv\Scripts\python.exe" (
    echo Run install.bat first.
    pause
    exit /b 1
)

call venv\Scripts\activate.bat

echo ===========================================
echo             KinoMind AI Server
echo ===========================================
echo.

echo Available models:
ollama list

echo.
echo Local network addresses:
ipconfig | findstr /i IPv4

echo.
echo Server:
echo http://localhost:8090
echo.
echo Status check:
echo http://localhost:8090/api/status
echo.
echo Plugin:
echo http://IP-ADDRESS:8090/kinomind.js
echo.

python server.py

pause
