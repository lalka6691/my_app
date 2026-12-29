# VoiceLife — офлайн голосовой дневник

Локальный голосовой дневник на FastAPI + Whisper + Ollama. Весь конвейер работает на вашем компьютере (диск `I:`), данные не уходят в облако.

**Сценарий использования:** в течение недели наговариваете голосовые на телефон, в конце недели копируете в `inbox/`. Программа автоматически распознаёт речь через Whisper, определяет дату записи, структурирует по дням через LLM (qwen3:14b через Ollama), сохраняет в SQLite и Excel, показывает в веб-интерфейсе с календарём и редактором.

## Структура проекта

```
voicelife/
├── .venv/                  # виртуальное окружение Python
├── web_app/                # веб-интерфейс (HTML/CSS/JS)
│   ├── index.html          # главная страница
│   ├── app.js              # логика интерфейса
│   └── style.css           # стили
├── inbox/                  # сюда кладите .m4a / .mp3 / .wav для обработки
├── archive/YYYY/MM/        # обработанные файлы (по году/месяцу logical_date)
├── output/
│   ├── diary.db            # SQLite — источник правды
│   └── diary.xlsx          # Excel — человекочитаемая копия
├── main.py                 # FastAPI сервер + API
├── process_folder.py       # пайплайн Whisper → LLM → SQLite → Excel
├── db.py                   # SQLite слой (схема, миграция)
├── prompts.py              # системный промпт для LLM
├── compare_asr.py          # сравнение Whisper-моделей (подготовка)
├── requirements.txt        # зависимости Python
├── .env                    # конфигурация
└── run_diary.bat           # запуск сервера под Windows
```

## Быстрый старт

### 1. Ollama и модель

```powershell
setx OLLAMA_MODELS "I:\ollama\models"
# перезапустите Ollama после этого
ollama pull qwen3:14b
```

### 2. Окружение Python

```powershell
cd I:\my_app\voicelife
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 3. Голосовые в inbox

Скопируйте `.m4a`, `.mp3`, `.wav`, `.ogg`, `.opus`, `.aac` в `inbox/`.

Имена файлов могут содержать дату — тогда она используется как дата записи:
- `2026-12-13_08-30.mp3`
- `20261213_083000.mp3`
- `voice_2026-12-13_08-30.m4a`
- `2026-12-13.mp3` (только дата)

Если дата не найдена — используется время модификации файла.

### 4. Запуск сервера

```powershell
.\run_diary.bat
# или напрямую:
& .\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8000
```

Сервер: `http://localhost:8000/` (и по локальному IP, например `http://192.168.3.2:8000/` — для телефона/эмулятора Android Studio).

### 5. Обработка

Откройте `http://localhost:8000/`. Нажмите **🚀 Обработать inbox** — запустится Whisper → Ollama → SQLite → Excel.

### 6. Редактирование и экспорт

В браузере можно просматривать дни в календаре или списке, править текст, слушать аудио, экспортировать в Excel (`📊 Excel`).

## Веб-интерфейс

| Раздел | Описание |
|--------|----------|
| `/` | Главная страница с календарём и списком дней |
| `/days` | API: список всех дней (JSON) |
| `/days/{date}` | API: детали конкретного дня (JSON); `PUT /days/{date}` — сохранить правку дня |
| `/days/{date}/audio` | API: аудиофайлы дня |
| `/audio/{file_hash}` | API: скачать аудиофайл по хешу |
| `/upload` | API: приём аудио (multipart: `files` — список, либо `file` + опц. `recorded_at`) |
| `/process` | API: запуск пайплайна по файлам в `inbox/` |
| `/notes/{date}` | API: GET — транскрипции дня, PUT — сохранить правку |
| `/export/excel` | Скачать `diary.xlsx` |
| `/docs` | Swagger UI со всеми эндпоинтами |

Переключайтесь между видом «Список» и «Календарь» кнопками вверху страницы. В календаре дни с записями помечаются цветной точкой (цвет дня), клик по дню открывает редактор.

## Мобильное приложение (React Native / Expo)

Проект в папке `../voicelife-mobile/` (Expo SDK 58, TypeScript, React Navigation).

```powershell
cd I:\my_app\voicelife-mobile
npm install
npx expo start        # откройте QR в Expo Go на телефоне (та же Wi-Fi сеть, что и ПК)
```

Экран записи: запись голоса → сохранение `.m4a` (`voice_yyyyMMdd_HHmmss.m4a`) в локальную очередь (SQLite) →
кнопка «Отправить все» (`POST /upload` → `POST /process`) → календарь / карточка дня с аудио и транскрипциями.
Адрес сервера задаётся на экране «Настройки» (по умолчанию `http://192.168.3.2:8000`).

## Переменные окружения (`.env`)

| Переменная | Значение по умолчанию | Описание |
|------------|----------------------|----------|
| `OLLAMA_MODEL` | `qwen3:14b` | Модель Ollama для структурирования |
| `OLLAMA_HOST` | `http://localhost:11434` | Хост Ollama API |
| `OLLAMA_MODELS_PATH` | `I:\ollama\models` | Путь к моделям Ollama (справочно) |
| `WHISPER_MODEL` | `large-v3-turbo` | Модель Whisper для транскрибации |
| `WHISPER_MODEL_LARGE` | `large-v3` | Модель Whisper для шумных записей |
| `WHISPER_MODEL_TURBO` | `large-v3-turbo` | Модель Whisper для тихих записей |
| `WHISPER_DEVICE` | `cuda` | Устройство для Whisper (`cuda` / `cpu`) |
| `WHISPER_COMPUTE_TYPE` | `float16` | Тип вычислений Whisper (`float16` / `int8`) |
| `USE_VAD` | `false` | Включить silero-vad для обрезки тишины |
| `STT_CONFIDENCE_THRESHOLD` | `-1.0` | Порог avg_logprob для отметки low_confidence |
| `DREAM_CUTOFF_HOUR` | `12` | Записи с 00:00 до 03:59 относятся к прошлому дню |

## CUDA / DLL (Windows)

Если faster-whisper не находит cuBLAS/cuDNN:

```powershell
& .\.venv\Scripts\python.exe -m pip install nvidia-cublas-cu12 nvidia-cudnn-cu12
```

Или раскомментируйте строки с `os.add_dll_directory()` в начале `process_folder.py`, указав путь к `.venv\Lib\site-packages\nvidia\cublas\bin` и `...\nvidia\cudnn\bin`.

## Примечание про silero-vad

VAD опционален (`USE_VAD=false` по умолчанию). Для включения потребуется `torchaudio`:

```powershell
& .\.venv\Scripts\python.exe -m pip install torchaudio --index-url https://download.pytorch.org/whl/cu121
```

## GigaAM (альтернатива для русского)

Как альтернатива faster-whisper для русского языка можно рассмотреть GigaAM (Сбер), но он не интегрирован в текущей версии.

## Миграция SQLite

При первом запуске после обновления код автоматически вызывает `migrate_db()` — добавляет новые колонки через `ALTER TABLE ADD COLUMN`. Старые данные сохраняются.

Текущая схема включает таблицы: `days`, `notes`, `processed_files`, `games`, `expenses`, `health`.
