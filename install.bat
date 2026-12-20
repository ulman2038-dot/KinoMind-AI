@echo off
title KinoMind AI - Installer

cd /d "%~dp0"

echo ===========================================
echo          KinoMind AI Installer
echo ===========================================
echo.

where python >nul 2>&1

if errorlevel 1 (
    echo Python is not installed.
    echo https://www.python.org/downloads/
    pause
    exit /b 1
)

where ollama >nul 2>&1

if errorlevel 1 (
    echo Ollama is not installed.
    echo https://ollama.com/download
    pause
    exit /b 1
)

if not exist "venv\Scripts\python.exe" (
    python -m venv venv
    if errorlevel 1 goto error
)

call venv\Scripts\activate.bat

python -m pip install --upgrade pip

python -m pip install -r requirements.txt

if errorlevel 1 goto error

echo.
echo Downloading the main neural network (Ornith-1.5-9B)...
echo.

ollama pull hf.co/mradermacher/Ornith-1.5-9B-uncensored-GGUF:IQ4_XS

if errorlevel 1 goto error

echo.
echo Downloading the semantic search model...
echo.

ollama pull bge-m3

if errorlevel 1 goto error

if not exist data mkdir data

echo.
echo ===========================================
echo Installation complete.
echo Run start.bat
echo ===========================================

pause
exit /b 0

:error

echo.
echo Installation error.
echo Check Python, Ollama and your connection.
pause
exit /b 1
