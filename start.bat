@echo off
chcp 65001 >nul
cd /d "%~dp0"

rem py 또는 python 중 실제로 실행되는 것을 찾습니다.
py -3 -c "import sys" >nul 2>nul
if not errorlevel 1 (
    py -3 server.py
    goto end
)
python -c "import sys" >nul 2>nul
if not errorlevel 1 (
    python server.py
    goto end
)

echo Python이 설치되어 있지 않습니다.
echo https://www.python.org/downloads/ 에서 설치한 뒤 다시 실행하세요.
echo 설치할 때 "Add python.exe to PATH"를 선택하세요.

:end
pause
