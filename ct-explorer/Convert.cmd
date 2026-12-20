@echo off
cd /d "%~dp0"
if "%~1"=="" exit /b 1
if exist Local.ctpack (echo Move Local.ctpack before continuing. & pause & exit /b 1)
.venv\Scripts\python prepare.py "%~1" --ai
pause
