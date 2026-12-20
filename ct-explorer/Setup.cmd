@echo off
cd /d "%~dp0"
py -3.12 -m venv .venv || exit /b 1
.venv\Scripts\python -m pip install --upgrade pip || exit /b 1
.venv\Scripts\python -m pip install torch==2.8.0 torchvision==0.23.0 --index-url https://download.pytorch.org/whl/cpu || exit /b 1
.venv\Scripts\python -m pip install TotalSegmentator==2.18.0 SimpleITK pydicom scipy || exit /b 1
echo Drag a CT ZIP or folder onto Convert.cmd
pause
