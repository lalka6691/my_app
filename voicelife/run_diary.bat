@echo off
chcp 65001 >nul
setlocal

REM ========================================
REM VoiceLife — run_diary.bat (Спринт 1)
REM Запускает FastAPI сервер для обработки голосовых дневников
REM ========================================

set "VENV_PYTHON=%~dp0.venv\Scripts\python.exe"
set "SERVER_SCRIPT=%~dp0main.py"
set "SERVER_PORT=8000"

if not exist "%VENV_PYTHON%" (
    echo ОШИБКА: Не найден .venv\Scripts\python.exe
    pause
    exit /b 1
)

if not exist "%SERVER_SCRIPT%" (
    echo ОШИБКА: Не найден main.py
    pause
    exit /b 1
)

echo ========================================
echo  VoiceLife Diary Server
echo ========================================
echo  Сервер: http://localhost:%SERVER_PORT%
echo  API docs: http://localhost:%SERVER_PORT%/docs
echo  health:   http://localhost:%SERVER_PORT%/health
echo ========================================
echo  Ожидание файлов в папку inbox/
echo  После загрузки файлов отправьте POST на /process
echo  Или просто загрузите файлы — они будут готовы к обработке
echo ========================================
echo.

REM Запускаем uvicorn
"%VENV_PYTHON%" -m uvicorn main:app --host 0.0.0.0 --port %SERVER_PORT%

endlocal