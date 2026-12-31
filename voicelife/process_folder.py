import os
import sys
import gc
import json
import hashlib
import shutil
import re
import re
from datetime import datetime, timedelta
from pathlib import Path

# На Windows stdout/stderr могут быть в cp1251 (например, при перенаправлении в файл).
# Принудительно включаем UTF-8, чтобы кириллица и символы вроде «→» не валили print().
for _stream_name in ("stdout", "stderr"):
    _stream = getattr(sys, _stream_name, None)
    if _stream is not None and hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

# CUDA DLLs для faster-whisper (nvidia-cublas-cu12, nvidia-cudnn-cu12)
_venv = Path(__file__).parent / ".venv" / "Lib" / "site-packages" / "nvidia"
for _sub in ["cublas/bin", "cudnn/bin"]:
    _p = _venv / _sub
    if _p.exists():
        os.add_dll_directory(str(_p))
        # Также добавляем в PATH для надёжности (DLL зависимости)
        os.environ["PATH"] = str(_p) + os.pathsep + os.environ.get("PATH", "")


from dotenv import load_dotenv
load_dotenv()

from faster_whisper import WhisperModel
import ollama
from pydantic import BaseModel, ValidationError

import db
import prompts

INBOX = Path("inbox")
ARCHIVE = Path("archive")
OUTPUT = Path("output")

WHISPER_MODEL = os.getenv("WHISPER_MODEL", "large-v3-turbo")
WHISPER_MODEL_LARGE = os.getenv("WHISPER_MODEL_LARGE", "large-v3")
WHISPER_MODEL_TURBO = os.getenv("WHISPER_MODEL_TURBO", "large-v3-turbo")
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "cuda")
WHISPER_COMPUTE = os.getenv("WHISPER_COMPUTE_TYPE", "float16")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen3:14b")
USE_VAD = os.getenv("USE_VAD", "false").lower() == "true"
STT_CONFIDENCE_THRESHOLD = float(os.getenv("STT_CONFIDENCE_THRESHOLD", "-1.0"))
DREAM_CUTOFF_HOUR = int(os.getenv("DREAM_CUTOFF_HOUR", "12"))


def file_hash(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _parse_date_from_filename(name: str) -> datetime | None:
    """Пытается извлечь дату и время из имени файла.

    Поддерживаемые паттерны:
      2026-12-13_08-30.mp3
      2026-12-13 08-30.m4a
      20261213_083000.mp3
      voice_2026-12-13_08-30.mp3
      2026-12-13.mp3 (только дата, время 00:00)
    """
    patterns = [
        # YYYY-MM-DD_HH-MM or YYYY-MM-DD HH-MM
        (r"(\d{4})-(\d{2})-(\d{2})[_\s](\d{2})-(\d{2})", "%Y-%m-%d %H-%M"),
        # YYYYMMDD_HHMMSS
        (r"(\d{4})(\d{2})(\d{2})[_\s](\d{2})(\d{2})(\d{2})", "%Y%m%d %H%M%S"),
        # YYYY-MM-DD (только дата)
        (r"(\d{4})-(\d{2})-(\d{2})(?![\d])", "%Y-%m-%d"),
    ]
    for pattern, fmt in patterns:
        m = re.search(pattern, name)
        if m:
            try:
                groups = m.groups()
                if len(groups) == 5:
                    # YYYY-MM-DD HH-MM -> %Y-%m-%d %H-%M
                    dt_str = f"{groups[0]}-{groups[1]}-{groups[2]} {groups[3]}-{groups[4]}"
                elif len(groups) == 6:
                    # YYYYMMDD HHMMSS -> %Y%m%d %H%M%S
                    dt_str = f"{groups[0]}{groups[1]}{groups[2]} {groups[3]}{groups[4]}{groups[5]}"
                elif len(groups) == 3:
                    # YYYY-MM-DD -> %Y-%m-%d
                    dt_str = f"{groups[0]}-{groups[1]}-{groups[2]}"
                else:
                    continue
                return datetime.strptime(dt_str, fmt)
            except ValueError:
                continue
    return None


def recorded_at_from_file(path: Path) -> datetime:
    """Время записи аудио.

    Сначала пытаемся распарсить дату из имени файла (критично, когда
    голосовые копируются с телефона пачкой — mtime тогда будет датой
    копирования, а не записи). Фоллбэк — st_mtime файла.
    """
    parsed = _parse_date_from_filename(path.name)
    if parsed is not None:
        return parsed
    return datetime.fromtimestamp(path.stat().st_mtime)


def logical_date(recorded_at: datetime) -> str:
    """Правило ночных суток: записи с 00:00 до 03:59 относятся к предыдущему дню."""
    shifted = recorded_at - timedelta(hours=4)
    return shifted.date().isoformat()


def apply_vad(audio_path: Path) -> Path | None:
    """Обрезает тишину/ветер через silero-vad. Возвращает Path к обработанному файлу или None (fallback)."""
    if not USE_VAD:
        return None
    try:
        import torch
        import torchaudio
        model, utils = torch.hub.load(
            repo_or_dir="snakers4/silero-vad",
            model="silero_vad",
            trust_repo=True,
        )
        (get_speech_timestamps, _, read_audio, _, _) = utils
        wav = read_audio(str(audio_path))
        speech_timestamps = get_speech_timestamps(wav, model, sampling_rate=16000)
        if not speech_timestamps:
            return None
        # Сохраняем обрезанный аудио во временный файл
        import tempfile
        tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
        torchaudio.save(tmp.name, torch.from_numpy(wav[speech_timestamps[0]["start"]:speech_timestamps[-1]["end"]]).unsqueeze(0), 16000)
        return Path(tmp.name)
    except Exception as e:
        print(f"  [VAD] Отключён (ошибка: {e}), используем исходный файл")
        return None


def transcribe_all(conn, files: list[Path]) -> dict[str, list[dict]]:
    """Возвращает {logical_date: [ {file_hash, recorded_at, transcript, path, avg_logprob, no_speech_prob, low_confidence, is_dream}, ... ]}"""
    if not files:
        return {}

    print(f"[Whisper] Загружаю модель {WHISPER_MODEL} ({WHISPER_DEVICE}/{WHISPER_COMPUTE})...")
    model = WhisperModel(WHISPER_MODEL, device=WHISPER_DEVICE, compute_type=WHISPER_COMPUTE)

    by_date: dict[str, list[dict]] = {}
    low_conf_count = 0
    dream_count = 0
    for f in files:
        h = file_hash(f)
        if db.is_processed(conn, h):
            print(f"[Skip] {f.name} уже обработан")
            continue

        # Детект сна по префиксу dream_
        is_dream = f.name.lower().startswith("dream_")
        if is_dream:
            dream_count += 1

        # VAD (опционально)
        vad_path = apply_vad(f)
        transcribe_path = vad_path if vad_path else f

        print(f"[Whisper] {f.name}...")
        segments, info = model.transcribe(str(transcribe_path), language="ru", beam_size=5, vad_filter=USE_VAD)

        seg_texts = []
        total_logprob = 0.0
        total_no_speech = 0.0
        seg_count = 0
        for seg in segments:
            seg_texts.append(seg.text.strip())
            total_logprob += getattr(seg, "avg_logprob", -1.0)
            total_no_speech += getattr(seg, "no_speech_prob", 0.0)
            seg_count += 1

        text = " ".join(t for t in seg_texts if t).strip()
        avg_logprob = total_logprob / seg_count if seg_count > 0 else -1.0
        no_speech_prob = total_no_speech / seg_count if seg_count > 0 else 0.0

        low_confidence = (avg_logprob < STT_CONFIDENCE_THRESHOLD) or (no_speech_prob > 0.6)
        if low_confidence:
            low_conf_count += 1

        ra = recorded_at_from_file(f)
        ld = logical_date(ra)

        by_date.setdefault(ld, []).append({
            "file_hash": h,
            "recorded_at": ra.strftime("%Y-%m-%d %H:%M"),
            "transcript": text,
            "path": f,
            "avg_logprob": avg_logprob,
            "no_speech_prob": no_speech_prob,
            "low_confidence": low_confidence,
            "is_dream": is_dream,
        })
        print(f"  → {ld} | {len(text)} символов | avg_logprob={avg_logprob:.3f} | no_speech={no_speech_prob:.3f} | low_conf={low_confidence} | dream={is_dream}")

        # Удаляем временный VAD-файл если создавался
        if vad_path is not None:
            try:
                vad_path.unlink()
            except Exception:
                pass

    print(f"[Whisper] Итого: low_confidence={low_conf_count}, dreams={dream_count}")

    # Выгружаем Whisper из VRAM
    del model
    gc.collect()
    try:
        import torch
        torch.cuda.empty_cache()
    except Exception:
        pass
    print("[Whisper] Модель выгружена из VRAM")

    return by_date

class DaySchema(BaseModel):
    date: str
    day_color: str
    mood: int | None = None
    energy: int | None = None
    micro_summary: str
    keywords: list[str]
    wake_up: dict
    morning: str | None = None
    afternoon: str | None = None
    evening: str | None = None
    hygiene: list[str]
    location: str | None = None
    strangers: list[dict] = []
    games: list[dict]
    expenses: list[dict]
    health: list[dict]
    misc: str | None = None
    needs_review: bool = False
    review_reasons: list[str] = []
    facts_to_check: list[str] = []
    dreams: list[dict] = []


FACT_REGEX = re.compile(r"\d+[\d\s.,]*\s*\w+")


def extract_facts_to_check(notes: list[dict]) -> list[str]:
    """Извлекает строки с числами и контекстом из транскриптов для проверки пользователем."""
    facts = []
    seen = set()
    for n in notes:
        for m in FACT_REGEX.finditer(n["transcript"]):
            fact = m.group(0).strip()
            if fact not in seen:
                seen.add(fact)
                facts.append(fact)
    return facts


def ensure_ollama_running(timeout: float = 20.0) -> bool:
    """Проверяет доступность Ollama; если не отвечает — пробует запустить `ollama serve`.

    Возвращает True, если Ollama доступна. Модель в VRAM при этом не грузится —
    это делает только сам запрос структурирования (keep_alive=0 выгружает её потом).
    """
    import socket
    import subprocess
    import time as _time

    host = os.getenv("OLLAMA_HOST", "http://localhost:11434")
    # host может быть вида http://localhost:11434
    parts = host.replace("http://", "").replace("https://", "").split(":")
    h = parts[0] or "localhost"
    port = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else 11434

    def _port_open() -> bool:
        try:
            with socket.create_connection((h, port), timeout=1.0):
                return True
        except OSError:
            return False

    if _port_open():
        return True

    candidates = [
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "Ollama", "ollama.exe"),
        "ollama",
    ]
    started = False
    for exe in candidates:
        if exe != "ollama" and not os.path.exists(exe):
            continue
        try:
            subprocess.Popen(
                [exe, "serve"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            started = True
            print(f"[Ollama] Не отвечала — запускаю: {exe} serve")
            break
        except Exception as e:
            print(f"[Ollama] Не удалось запустить {exe}: {e}")
    if not started:
        return False

    deadline = _time.time() + timeout
    while _time.time() < deadline:
        if _port_open():
            print("[Ollama] Поднялась и отвечает.")
            return True
        _time.sleep(1.0)
    return False


def structure_day(ld: str, notes: list[dict]) -> dict:
    notes_block = prompts.build_notes_block(notes)
    user_msg = prompts.USER_TEMPLATE.format(logical_date=ld, notes_block=notes_block)

    # needs_review: true если хотя бы одна заметка low_confidence (Whisper не уверен)
    low_conf_notes = [n for n in notes if n.get("low_confidence", False)]
    needs_review = bool(low_conf_notes)

    # facts_to_check: числа с контекстом из транскриптов
    facts_to_check = extract_facts_to_check(notes)

    print(f"[LLM] Структурирую {ld} ({len(notes)} заметок, needs_review={needs_review}, facts={len(facts_to_check)})...")
    for attempt in range(3):
        try:
            resp = ollama.chat(
                model=OLLAMA_MODEL,
                messages=[
                    {"role": "system", "content": prompts.SYSTEM_PROMPT},
                    {"role": "user", "content": user_msg},
                ],
                format="json",
                options={"temperature": 0.1, "num_ctx": 8192},
                keep_alive=0,
            )
            raw = resp["message"]["content"]
            data = json.loads(raw)
            validated = DaySchema(**data).model_dump()
            # Причины «требует проверки»: недостоверный Whisper и/или сам LLM
            reasons: list[str] = []
            if needs_review:
                reasons.append("whisper_low_confidence")
            if validated.get("needs_review"):
                reasons.append("llm_unsure")
            # Не даём LLM включать флаг «на пустом месте»: только если есть причина
            validated["needs_review"] = bool(reasons)
            validated["review_reasons"] = reasons
            validated["facts_to_check"] = facts_to_check
            return validated
        except (json.JSONDecodeError, ValidationError) as e:
            print(f"  [Retry {attempt+1}] Ошибка валидации: {e}")
    raise RuntimeError(f"LLM не смогла вернуть валидный JSON для {ld}")


def export_excel(conn):
    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    ws.title = "Дни"
    headers = ["Дата", "Цвет", "Микро-вывод", "Пробуждение", "Утро", "День", "Вечер",
               "Гигиена", "Локация", "Игры", "Траты", "Здоровье", "Прочее",
               "Требует проверки", "Факты для проверки", "Сны"]
    ws.append(headers)

    cur = conn.execute(
        "SELECT logical_date, day_color, micro_summary, wake_up, morning, afternoon, evening, hygiene, location, misc, needs_review, facts_to_check, dreams FROM days ORDER BY logical_date"
    )
    for row in cur.fetchall():
        ld = row[0]
        games = conn.execute("SELECT title,status,with_whom,impression FROM games WHERE logical_date=?", (ld,)).fetchall()
        exp = conn.execute("SELECT item,cost,note FROM expenses WHERE logical_date=?", (ld,)).fetchall()
        hl = conn.execute("SELECT topic,details FROM health WHERE logical_date=?", (ld,)).fetchall()
        facts = json.loads(row[11]) if row[11] else []
        dreams = json.loads(row[12]) if row[12] else []
        ws.append([
            row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[7], row[8],
            "; ".join(f"{g[0]} ({g[1]})" for g in games),
            "; ".join(f"{e[0]} {e[1] or ''}" for e in exp),
            "; ".join(f"{h[0]}: {h[1]}" for h in hl),
            row[9],
            "Да" if row[10] else "Нет",
            "; ".join(facts),
            "; ".join(f"{d.get('text','')}" + (f" [{d.get('emotions','')}]" if d.get('emotions') else "") for d in dreams),
        ])
    OUTPUT.mkdir(exist_ok=True)
    out = OUTPUT / "diary.xlsx"
    wb.save(out)
    print(f"[Excel] Сохранено: {out}")


def main():
    conn = db.init_db()
    OUTPUT.mkdir(exist_ok=True)
    ARCHIVE.mkdir(exist_ok=True)

    audio_exts = {".m4a", ".mp3", ".wav", ".ogg", ".opus", ".aac"}
    files = [p for p in INBOX.iterdir() if p.suffix.lower() in audio_exts]
    if not files:
        print("В inbox/ нет аудиофайлов.")
        return

    print(f"Найдено файлов: {len(files)}")

    # Этап 1: Whisper
    by_date = transcribe_all(conn, files)

    # Этап 2: LLM по дням
    total_dreams = 0
    total_low_conf = 0
    for ld, notes in sorted(by_date.items()):
        day_json = structure_day(ld, notes)
        # Сохраняем транскрипты
        for n in notes:
            db.save_note(
                conn,
                n["file_hash"],
                n["recorded_at"],
                ld,
                n["transcript"],
                avg_logprob=n.get("avg_logprob"),
                no_speech_prob=n.get("no_speech_prob"),
                low_confidence=n.get("low_confidence", False),
                is_dream=n.get("is_dream", False),
                filename=n["path"].name,
            )
            if n.get("is_dream"):
                total_dreams += 1
            if n.get("low_confidence"):
                total_low_conf += 1
        db.upsert_day(conn, day_json)
        for n in notes:
            db.mark_processed(conn, n["file_hash"], ld, datetime.now().isoformat())
        print(f"  → {ld} сохранён | dreams={sum(1 for n in notes if n.get('is_dream'))} | low_conf={sum(1 for n in notes if n.get('low_confidence'))}")

    # Этап 3: Excel
    export_excel(conn)

    # Этап 4: архив обработанных файлов
    for f in files:
        h = file_hash(f)
        cur = conn.execute("SELECT logical_date FROM processed_files WHERE file_hash=?", (h,))
        row = cur.fetchone()
        if row:
            ld = row[0]
            year, month, _ = ld.split("-")
            dest = ARCHIVE / year / month
            dest.mkdir(parents=True, exist_ok=True)
            shutil.move(str(f), str(dest / f.name))

    # Проверка выгрузки Ollama
    try:
        import subprocess
        out = subprocess.check_output(["ollama", "ps"], text=True)
        print("\n[Ollama] Активные модели:\n" + out)
    except Exception:
        pass

    conn.close()
    print(f"\nИтого: dreams={total_dreams}, low_confidence={total_low_conf}")
    print("\nГотово.")


if __name__ == "__main__":
    main()