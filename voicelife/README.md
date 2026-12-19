# VoiceLife — офлайн голосовой дневник (Спринт 0)

## Структура проекта
```
voicelife/
├── .venv/              # виртуальное окружение Python
├── inbox/              # сюда кладите .m4a / .mp3 / .wav для обработки
├── archive/YYYY/MM/    # обработанные файлы (размещаются по году/месяцу logical_date)
├── output/
│   ├── diary.db        # SQLite — источник правды
│   └── diary.xlsx      # Excel — человекочитаемая копия
├── process_folder.py   # главный скрипт пайплайна
├── db.py               # SQLite слой (схема, идемпотентность, миграция)
├── prompts.py          # системный промпт для LLM + сборка текста заметок
├── compare_asr.py      # скрипт сравнения large-v3 vs turbo (подготовка)
├── requirements.txt    # зависимости Python
└── .env                # конфигурация
```

## Установка Ollama и модели (диск I:)

Требование проекта: весь проект и Ollama с моделями — на диске `I:`.

### 1. Установите Ollama
Скачайте Windows-инсталлятор с [ollama.com](https://ollama.com) и установите. Бинарник Ollama встанет на `C:` (это стандарт behaviour инсталлятора), но **модели можно перенести на `I:`**.

### 2. Перенесите модели на I:
После установки Ollama, но перед скачиванием моделей, задайте переменную окружения:

```powershell
setx OLLAMA_MODELS "I:\ollama\models"
```

Затем перезапустите Ollama (выйти из трея и запустить снова).

### 3. Скачайте модель
```powershell
ollama pull qwen3:8b
```

Проверьте, что модель скачалась в `I:\ollama\models\blobs`.

### 4. Проверка
```powershell
ollama run qwen3:8b "Привет, ответь одним словом"
ollama ps
```

## Запуск пайплайна (Спринт 0)

```powershell
cd I:\my_app\voicelife
& .\.venv\Scripts\python.exe process_folder.py
```

Положите 3–5 аудиофайлов в `inbox/` перед запуском.

## Переменные окружения (.env)

| Переменная | Значение по умолчанию | Описание |
|---|---|---|
| `OLLAMA_MODEL` | `qwen3:8b` | Модель Ollama для структурирования |
| `OLLAMA_HOST` | `http://localhost:11434` | Хост Ollama API |
| `OLLAMA_MODELS_PATH` | `I:\ollama\models` | Путь к моделям Ollama (справочно) |
| `WHISPER_MODEL` | `large-v3-turbo` | Модель Whisper для транскрибации |
| `WHISPER_MODEL_LARGE` | `large-v3` | Модель Whisper для шумных записей |
| `WHISPER_MODEL_TURBO` | `large-v3-turbo` | Модель Whisper для тихих записей |
| `WHISPER_DEVICE` | `cuda` | Устройство для Whisper (cuda/cpu) |
| `WHISPER_COMPUTE_TYPE` | `float16` | Тип вычислений (float16/int8) |
| `USE_VAD` | `false` | Включить silero-vad для обрезки тишины |
| `STT_CONFIDENCE_THRESHOLD` | `-1.0` | Порог avg_logprob для low_confidence |
| `DREAM_CUTOFF_HOUR` | `12` | Сны до этого часа относятся к прошлой ночи |

## CUDA / DLL (Windows)

Если faster-whisper не находит cuBLAS/cuDNN, раскомментируйте в начале `process_folder.py` строки с `os.add_dll_directory()` и укажите путь к `.venv\Lib\site-packages\nvidia\cublas\bin` и `...\nvidia\cudnn\bin`.

Или установите пакеты:
```powershell
& .\.venv\Scripts\python.exe -m pip install nvidia-cublas-cu12 nvidia-cudnn-cu12
```

## Примечание про silero-vad

VAD опционален (`USE_VAD=false` по умолчанию). Для включения потребуется `torchaudio` (входит в `torch`). Установка:
```powershell
& .\.venv\Scripts\python.exe -m pip install torchaudio --index-url https://download.pytorch.org/whl/cu121
```

## GigaAM (альтернатива для русского)

Как альтернатива faster-whisper для русского языка можно рассмотреть GigaAM (Сбер), но он не интегрирован в текущей версии.

## Миграция SQLite

При первом запуске после обновления код автоматически вызывает `migrate_db()` — добавляет новые колонки (`avg_logprob`, `no_speech_prob`, `low_confidence`, `is_dream` в `notes`; `needs_review`, `facts_to_check`, `dreams` в `days`) через `ALTER TABLE ADD COLUMN`. Старые данные сохраняются.