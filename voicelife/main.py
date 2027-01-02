"""
VoiceLife — FastAPI сервер (Спринт 1).

Эндпоинты:
  GET  /health   — проверка работоспособности
  POST /upload   — приём аудиофайлов (сохраняет в inbox/)
  POST /process  — запуск обработки файлов из inbox/ (Whisper → LLM → SQLite → Excel)
  GET  /days     — получение списка дней
  GET  /days/{date}   — детали конкретного дня
  POST /notes    — сохранение ручной правки транскрипции
  GET  /notes/{logical_date}   — получить оригинальные транскрипты
"""

import os
import sys
import json
import shutil
import hashlib
from datetime import datetime
from pathlib import Path
from typing import List, Optional

# На Windows stdout/stderr могут быть в cp1251 (при перенаправлении в файл) —
# включаем UTF-8, чтобы кириллица и «→» не валили print().
for _stream_name in ("stdout", "stderr"):
    _stream = getattr(sys, _stream_name, None)
    if _stream is not None and hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

from fastapi import FastAPI, UploadFile, File, HTTPException, Form
from fastapi.responses import JSONResponse, FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import uvicorn

from pydantic import ValidationError

from dotenv import load_dotenv
load_dotenv()

import db
import process_folder

app = FastAPI(title="VoiceLife Diary Server", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

INBOX = Path("inbox")
ARCHIVE = Path("archive")
OUTPUT = Path("output")
_AUDIO_PATH_CACHE: dict[str, Path] = {}

# Защита от параллельной обработки (один тяжёлый пайплайн за раз)
import threading
_PROCESS_LOCK = threading.Lock()


def _ensure_dirs():
    INBOX.mkdir(exist_ok=True)
    ARCHIVE.mkdir(exist_ok=True)
    OUTPUT.mkdir(exist_ok=True)


def _save_upload(file: UploadFile, recorded_at: Optional[str] = None) -> Path:
    """Сохраняет загруженный файл в inbox/.

    Если клиент передал recorded_at (ISO или 'YYYY-MM-DD HH:MM'), дата
    встраивается в имя файла, чтобы пайплайн использовал её как время записи.
    Иначе используется исходное имя (дата в имени, например voice_YYYYMMDD_HHMMSS.m4a,
    распознаётся автоматически).
    """
    _ensure_dirs()
    safe_name = Path(file.filename or "upload.bin").name
    if recorded_at:
        dt = None
        for fmt in ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
            try:
                dt = datetime.strptime(recorded_at[:19], fmt)
                break
            except ValueError:
                continue
        if dt is not None:
            ext = Path(safe_name).suffix.lower() or ".m4a"
            safe_name = f"voice_{dt.strftime('%Y%m%d_%H%M%S')}{ext}"
    dest = INBOX / safe_name
    with open(dest, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
    return dest


def _notes_for_day(conn, ld: str) -> list[dict]:
    """Все заметки дня (audio + text) в формате, который ждёт structure_day."""
    cur = conn.execute(
        "SELECT recorded_at, transcript, low_confidence, is_dream, source FROM notes WHERE logical_date=? ORDER BY recorded_at, id",
        (ld,),
    )
    notes = []
    for recorded_at, transcript, low_confidence, is_dream, source in cur.fetchall():
        notes.append({
            "recorded_at": recorded_at or "",
            "transcript": transcript or "",
            "low_confidence": bool(low_confidence),
            "is_dream": bool(is_dream),
            "source": source or "audio",
        })
    return notes


def _run_pipeline(date: Optional[str] = None) -> dict:
    """Обработка inbox и/или переструктурирование дня.

    date=None  — обычный режим: все файлы из inbox + дни с необработанными
                 текстовыми заметками.
    date=YYYY-MM-DD — перестроить ТОЛЬКО этот день по его заметкам (notes),
                 не трогая файлы inbox.
    """
    conn = db.init_db()
    log_id = db.log_process_start(conn, what=(f"day:{date}" if date else "inbox"))
    try:
        audio_exts = {".m4a", ".mp3", ".wav", ".ogg", ".opus", ".aac"}
        files: list[Path] = []
        days_to_process: set[str] = set()

        if date:
            days_to_process.add(date)
        else:
            files = [p for p in INBOX.iterdir() if p.suffix.lower() in audio_exts]

            # Дни с ещё не структурированными текстовыми заметками
            text_days = conn.execute(
                """SELECT DISTINCT n.logical_date
                   FROM notes n
                   LEFT JOIN processed_files p ON p.file_hash = n.file_hash
                   WHERE n.source='text' AND p.file_hash IS NULL"""
            ).fetchall()
            for (ld,) in text_days:
                if ld:
                    days_to_process.add(ld)

            if not files and not days_to_process:
                msg = "Нет файлов в inbox/ и текстовых заметок"
                db.log_process_finish(conn, log_id, "ok", message=msg)
                conn.close()
                return {"processed": 0, "message": msg}

        if not process_folder.ensure_ollama_running():
            raise HTTPException(
                status_code=503,
                detail="Ollama не запущена и не удалось её запустить. Запустите Ollama (меню Пуск) и повторите.",
            )

        by_date = process_folder.transcribe_all(conn, files) if files else {}

        total_dreams = 0
        total_low_conf = 0
        for ld, notes in sorted(by_date.items()):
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
                    source="audio",
                )
                if n.get("is_dream"):
                    total_dreams += 1
                if n.get("low_confidence"):
                    total_low_conf += 1
            days_to_process.add(ld)
            for n in notes:
                db.mark_processed(conn, n["file_hash"], ld, datetime.now().isoformat())

        # Структурируем каждый затронутый день по ВСЕМ его заметкам (audio + text)
        for ld in sorted(days_to_process):
            day_notes = _notes_for_day(conn, ld)
            if not day_notes:
                continue
            day_json = process_folder.structure_day(ld, day_notes)
            db.upsert_day(conn, day_json)
            # помечаем текстовые заметки дня обработанными
            conn.execute(
                """INSERT OR IGNORE INTO processed_files (file_hash, logical_date, processed_at)
                   SELECT file_hash, ?, ? FROM notes
                   WHERE logical_date=? AND source='text'""",
                (ld, datetime.now().isoformat(), ld),
            )
            conn.commit()

        process_folder.export_excel(conn)

        for f in files:
            h = process_folder.file_hash(f)
            cur = conn.execute(
                "SELECT logical_date FROM processed_files WHERE file_hash=?", (h,)
            )
            row = cur.fetchone()
            if row:
                ld = row[0]
                year, month, _ = ld.split("-")
                dest = ARCHIVE / year / month
                dest.mkdir(parents=True, exist_ok=True)
                shutil.move(str(f), str(dest / f.name))

        result = {
            "processed": len(files),
            "days": sorted(days_to_process),
            "dreams": total_dreams,
            "low_confidence": total_low_conf,
            "message": (f"День {date} перестроен" if date
                        else f"Обработано {len(files)} файлов, дней: {len(days_to_process)}"),
        }
        db.log_process_finish(
            conn, log_id, "ok", files_ok=len(files), days=sorted(days_to_process), message=result["message"]
        )
        conn.close()
        return result
    except HTTPException as he:
        try:
            db.log_process_finish(conn, log_id, "error", error=str(he.detail))
            conn.close()
        except Exception:
            pass
        raise
    except Exception as e:
        try:
            db.log_process_finish(conn, log_id, "error", error=f"{type(e).__name__}: {e}")
            conn.close()
        except Exception:
            pass
        raise e


@app.get("/health")
async def health():
    return {"status": "ok", "service": "voicelife-diary"}


@app.post("/upload")
async def upload(
    files: Optional[List[UploadFile]] = File(None),
    file: Optional[UploadFile] = File(None),
    recorded_at: Optional[str] = Form(None),
):
    """Принимает аудиофайлы в inbox/.

    Поддерживает два формата multipart:
      - files: список файлов (веб-интерфейс)
      - file: один файл (мобильный клиент) + опциональный recorded_at
    """
    _ensure_dirs()
    uploads: List[UploadFile] = []
    if files:
        uploads.extend(files)
    if file is not None:
        uploads.append(file)
    if not uploads:
        raise HTTPException(status_code=400, detail="Файл не передан")

    saved = []
    for up in uploads:
        ext = Path(up.filename or "").suffix.lower()
        if ext not in {".m4a", ".mp3", ".wav", ".ogg", ".opus", ".aac"}:
            raise HTTPException(status_code=400, detail=f"Неподдерживаемый формат: {up.filename}")
        dest = _save_upload(up, recorded_at=recorded_at)
        saved.append({"filename": up.filename, "saved_as": str(dest)})
    return {"saved": saved, "count": len(saved), "status": "ok", "message": "Файлы загружены"}


@app.post("/process")
def process(date: Optional[str] = None):
    """Запуск пайплайна. Обычный def — FastAPI выполнит в threadpool,
    чтобы сервер не переставал отвечать на /days на время Whisper/LLM.

    `date=YYYY-MM-DD` (query) — перестроить только этот день по его заметкам.
    Защищён от параллельного запуска (409, если обработка уже идёт).
    """
    if not _PROCESS_LOCK.acquire(blocking=False):
        raise HTTPException(status_code=409, detail="Обработка уже идёт, подождите")
    try:
        result = _run_pipeline(date=date)
        return JSONResponse(content=result)
    except HTTPException:
        raise
    finally:
        _PROCESS_LOCK.release()


@app.get("/process/log")
async def process_log(limit: int = 20):
    """Журнал последних обработок (для «Повторить» и диагностики)."""
    conn = db.init_db()
    try:
        entries = db.get_process_log(conn, limit=limit)
        last_error = next((e for e in entries if e["status"] == "error"), None)
        return {"log": entries, "last_error": last_error}
    finally:
        conn.close()


@app.get("/days")
async def get_days():
    conn = db.init_db()
    try:
        cur = conn.execute(
            "SELECT logical_date, day_color, micro_summary, needs_review, facts_to_check, dreams, strangers, keywords, mood, energy, review_reasons, manually_edited FROM days ORDER BY logical_date"
        )
        days = []
        for row in cur.fetchall():
            days.append({
                "date": row[0],
                "day_color": row[1],
                "micro_summary": row[2],
                "needs_review": bool(row[3]),
                "facts_to_check": json.loads(row[4]) if row[4] else [],
                "dreams": json.loads(row[5]) if row[5] else [],
                "strangers": json.loads(row[6]) if row[6] else [],
                "keywords": json.loads(row[7]) if row[7] else [],
                "mood": row[8],
                "energy": row[9],
                "review_reasons": json.loads(row[10]) if row[10] else [],
                "manually_edited": bool(row[11]),
            })
        return {"days": days, "count": len(days)}
    finally:
        conn.close()


def _make_snippet(text: str, q: str, radius: int = 60) -> str:
    """Вырезка вокруг первого вхождения q (регистронезависимо)."""
    if not text:
        return ""
    low = text.lower()
    pos = low.find(q.lower())
    if pos < 0:
        return text[: radius * 2].strip()
    start = max(0, pos - radius)
    end = min(len(text), pos + len(q) + radius)
    snip = text[start:end].strip()
    return ("…" if start > 0 else "") + snip + ("…" if end < len(text) else "")


@app.get("/days/search")
async def search_days(q: str = ""):
    """Полнотекстовый поиск: по структуре дня (days) и по полным транскриптам (notes).

    Возвращает список совпадений: date, source ('day'|'note'), snippet.
    Ищется и в summary/полях дня, и в notes.transcript (полный текст Whisper/текстовых заметок).
    """
    q = (q or "").strip()
    if not q:
        return {"q": q, "results": [], "count": 0}

    conn = db.init_db()
    try:
        results: list[dict] = []

        # 1) По структуре дня
        cur = conn.execute(
            """SELECT logical_date, micro_summary, morning, afternoon, evening, misc, keywords, strangers
               FROM days
               WHERE micro_summary LIKE ? OR morning LIKE ? OR afternoon LIKE ? OR evening LIKE ?
                  OR misc LIKE ? OR keywords LIKE ? OR strangers LIKE ? OR logical_date LIKE ?
               ORDER BY logical_date DESC""",
            tuple([f"%{q}%"] * 8),
        )
        for row in cur.fetchall():
            ld = row[0]
            snippet = _make_snippet(row[1] or row[2] or row[3] or row[4] or row[5] or row[6] or row[7] or "", q)
            results.append({"date": ld, "source": "day", "snippet": snippet})

        # 2) По полным транскриптам (notes.transcript)
        cur = conn.execute(
            """SELECT id, logical_date, recorded_at, transcript, source
               FROM notes
               WHERE transcript LIKE ?
               ORDER BY logical_date DESC, recorded_at""",
            (f"%{q}%",),
        )
        for note_id, ld, recorded_at, transcript, source in cur.fetchall():
            results.append({
                "date": ld,
                "source": "note",
                "note_id": note_id,
                "recorded_at": recorded_at,
                "note_source": source or "audio",
                "snippet": _make_snippet(transcript or "", q),
            })

        return {"q": q, "results": results, "count": len(results)}
    finally:
        conn.close()


def _find_audio_file(file_hash: str) -> Path | None:
    """Ищет аудиофайл по хешу в inbox/ и archive/ (с кешированием)."""
    cached = _AUDIO_PATH_CACHE.get(file_hash)
    if cached is not None and cached.exists():
        return cached
    for root in [INBOX, ARCHIVE]:
        if not root.exists():
            continue
        for f in root.rglob("*"):
            if f.is_file() and f.suffix.lower() in {".m4a", ".mp3", ".wav", ".ogg", ".opus", ".aac"}:
                try:
                    if process_folder.file_hash(f) == file_hash:
                        _AUDIO_PATH_CACHE[file_hash] = f
                        return f
                except Exception:
                    continue
    return None


@app.get("/audio/{file_hash}")
async def get_audio(file_hash: str):
    """Отдаёт аудиофайл по его SHA-256 хешу."""
    audio_path = _find_audio_file(file_hash)
    if not audio_path or not audio_path.exists():
        raise HTTPException(status_code=404, detail="Аудиофайл не найден")
    return FileResponse(audio_path, media_type="audio/mp4")


@app.get("/days/{date}/audio")
async def get_day_audio(date: str):
    """Возвращает список аудиофайлов для дня."""
    conn = db.init_db()
    try:
        cur = conn.execute(
            "SELECT file_hash, filename FROM notes WHERE logical_date=? ORDER BY id",
            (date,),
        )
        rows = cur.fetchall()
        audio = []
        for file_hash, filename in rows:
            audio_path = _find_audio_file(file_hash)
            if audio_path and audio_path.exists():
                audio.append({
                    "file_hash": file_hash,
                    "filename": filename or audio_path.name,
                    "url": f"/audio/{file_hash}",
                })
        return {"audio": audio}
    finally:
        conn.close()


@app.get("/days/{logical_date}")
async def get_day(logical_date: str):
    conn = db.init_db()
    try:
        cur = conn.execute(
            "SELECT logical_date, day_color, micro_summary, wake_up, morning, afternoon, evening, hygiene, location, misc, needs_review, facts_to_check, dreams, strangers, keywords, mood, energy, review_reasons, manually_edited FROM days WHERE logical_date=?",
            (logical_date,),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"День {logical_date} не найден")

        games = conn.execute(
            "SELECT title, status, with_whom, impression FROM games WHERE logical_date=?", (logical_date,)
        ).fetchall()
        expenses = conn.execute(
            "SELECT item, cost, note FROM expenses WHERE logical_date=?", (logical_date,)
        ).fetchall()
        health_rows = conn.execute(
            "SELECT topic, details FROM health WHERE logical_date=?", (logical_date,)
        ).fetchall()

        return {
            "date": row[0],
            "day_color": row[1],
            "micro_summary": row[2],
            "wake_up": json.loads(row[3]) if row[3] else None,
            "morning": row[4],
            "afternoon": row[5],
            "evening": row[6],
            "hygiene": json.loads(row[7]) if row[7] else [],
            "location": row[8],
            "misc": row[9],
            "needs_review": bool(row[10]),
            "facts_to_check": json.loads(row[11]) if row[11] else [],
            "dreams": json.loads(row[12]) if row[12] else [],
            "strangers": json.loads(row[13]) if row[13] else [],
            "keywords": json.loads(row[14]) if row[14] else [],
            "mood": row[15],
            "energy": row[16],
            "review_reasons": json.loads(row[17]) if row[17] else [],
            "manually_edited": bool(row[18]),
            "games": [
                {"title": g[0], "status": g[1], "with_whom": g[2], "impression": g[3]} for g in games
            ],
            "expenses": [
                {"item": e[0], "cost": e[1], "note": e[2]} for e in expenses
            ],
            "health": [
                {"topic": h[0], "details": h[1]} for h in health_rows
            ],
        }
    finally:
        conn.close()


@app.put("/days/{logical_date}")
async def update_day(logical_date: str, request: dict):
    """Сохраняет ручную правку дня из веб-интерфейса / мобильного клиента.

    Перезаписывает содержимое days (и связанные games/expenses/health),
    если эти списки переданы в запросе.
    """
    conn = db.init_db()
    try:
        cur = conn.execute("SELECT raw_json FROM days WHERE logical_date=?", (logical_date,))
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"День {logical_date} не найден")

        existing = json.loads(row[0]) if row[0] else {}
        merged = dict(existing)
        for key in (
            "day_color", "micro_summary", "wake_up", "morning", "afternoon", "evening",
            "hygiene", "location", "strangers", "games", "expenses", "health", "misc",
            "needs_review", "facts_to_check", "dreams", "keywords", "mood", "energy", "review_reasons",
        ):
            if key in request:
                merged[key] = request[key]
        merged["date"] = logical_date
        merged["updated_at"] = datetime.now().isoformat()

        # Сохраняем только валидные поля через ту же схему, что и пайплайн
        DaySchema = process_folder.DaySchema
        try:
            validated = DaySchema(
                date=merged.get("date", logical_date),
                day_color=merged.get("day_color") or "blue",
                micro_summary=merged.get("micro_summary") or "",
                keywords=merged.get("keywords") or [],
                mood=merged.get("mood"),
                energy=merged.get("energy"),
                review_reasons=merged.get("review_reasons") or [],
                wake_up=merged.get("wake_up") or {},
                morning=merged.get("morning"),
                afternoon=merged.get("afternoon"),
                evening=merged.get("evening"),
                hygiene=merged.get("hygiene") or [],
                location=merged.get("location"),
                games=merged.get("games") or [],
                expenses=merged.get("expenses") or [],
                strangers=merged.get("strangers") or [],
                health=merged.get("health") or [],
                misc=merged.get("misc"),
                needs_review=bool(merged.get("needs_review", False)),
                facts_to_check=merged.get("facts_to_check") or [],
                dreams=merged.get("dreams") or [],
            )
        except ValidationError as e:
            raise HTTPException(status_code=422, detail=f"Некорректные данные: {e}")

        day_dict = validated.model_dump()
        day_dict["updated_at"] = merged["updated_at"]
        day_dict["manually_edited"] = 1
        day_dict["revision_source"] = "manual"
        db.upsert_day(conn, day_dict)

        # Синхронизируем дочерние таблицы, если они были переданы
        if "games" in request:
            conn.execute("DELETE FROM games WHERE logical_date=?", (logical_date,))
            for g in day_dict.get("games") or []:
                conn.execute(
                    "INSERT INTO games (logical_date, title, status, with_whom, impression) VALUES (?, ?, ?, ?, ?)",
                    (logical_date, g.get("title"), g.get("status"), g.get("with_whom"), g.get("impression")),
                )
        if "expenses" in request:
            conn.execute("DELETE FROM expenses WHERE logical_date=?", (logical_date,))
            for e in day_dict.get("expenses") or []:
                conn.execute(
                    "INSERT INTO expenses (logical_date, item, cost, note) VALUES (?, ?, ?, ?)",
                    (logical_date, e.get("item"), e.get("cost"), e.get("note")),
                )
        if "health" in request:
            conn.execute("DELETE FROM health WHERE logical_date=?", (logical_date,))
            for h in day_dict.get("health") or []:
                conn.execute(
                    "INSERT INTO health (logical_date, topic, details) VALUES (?, ?, ?)",
                    (logical_date, h.get("topic"), h.get("details")),
                )
        conn.commit()
        return {"status": "ok", "message": "День сохранён"}
    finally:
        conn.close()


@app.post("/notes/text")
async def add_text_note(request: dict):
    """Добавляет текстовую заметку (без Whisper).

    Тело: {"text": "...", "recorded_at"?: "YYYY-MM-DD HH:MM" | ISO}
    Возвращает созданную заметку. Логический день считается так же, как у аудио
    (записи 00:00–03:59 относятся к предыдущему дню).
    """
    text = (request.get("text") or "").strip()
    if not text:
        raise HTTPException(status_code=422, detail="Пустой текст заметки")
    recorded_at_raw = request.get("recorded_at")
    now = datetime.now()
    if recorded_at_raw:
        parsed = None
        for fmt in ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"):
            try:
                parsed = datetime.strptime(recorded_at_raw[:19], fmt)
                break
            except ValueError:
                continue
        if parsed is None:
            raise HTTPException(status_code=422, detail=f"Неверный формат recorded_at: {recorded_at_raw}")
        now = parsed

    ld = process_folder.logical_date(now)
    recorded_at = now.strftime("%Y-%m-%d %H:%M")
    file_hash = "text:" + hashlib.sha256(f"{text}|{recorded_at}".encode("utf-8")).hexdigest()

    conn = db.init_db()
    try:
        db.save_note(
            conn,
            file_hash,
            recorded_at,
            ld,
            text,
            low_confidence=False,
            is_dream=text.lower().startswith("dream_"),
            filename=None,
            source="text",
        )
        row = conn.execute("SELECT id FROM notes WHERE file_hash=?", (file_hash,)).fetchone()
        return {
            "status": "ok",
            "id": row[0] if row else None,
            "logical_date": ld,
            "recorded_at": recorded_at,
            "message": "Текстовая заметка сохранена",
        }
    finally:
        conn.close()


@app.get("/notes/{logical_date}")
async def get_notes(logical_date: str):
    """Возвращает список оригинальных транскрипций для дня."""
    conn = db.init_db()
    try:
        cur = conn.execute(
            "SELECT id, logical_date, transcript, original_transcript, user_corrected, low_confidence, source FROM notes WHERE logical_date=?",
            (logical_date,),
        )
        rows = cur.fetchall()
        notes = []
        for row in rows:
            notes.append({
                "id": row[0],
                "logical_date": row[1],
                "transcript": row[2],
                "original_transcript": row[2] if row[2] else "",
                "user_corrected": bool(row[4]),
                "low_confidence": bool(row[5]),
                "source": row[6] or "audio",
            })
        return {"notes": notes}
    finally:
        conn.close()


@app.put("/notes/{logical_date}")
async def update_note(logical_date: str, request: dict):
    """Сохраняет ручную правку ОДНОЙ транскрипции.

    Ожидает `id` заметки в теле запроса (или в query `?id=`).
    Без `id` — 400: раньше эндпоинт перезаписывал ВСЕ заметки дня одним текстом.
    """
    conn = db.init_db()
    try:
        note_id = request.get("id")
        if note_id is None:
            raise HTTPException(
                status_code=422,
                detail="Нужен id заметки: PUT /notes/{id} или тело с {\"id\": ...}",
            )
        cur = conn.execute(
            "SELECT id, transcript, original_transcript, user_corrected FROM notes WHERE id=? AND logical_date=?",
            (note_id, logical_date),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Заметка {note_id} за {logical_date} не найдена")

        transcript = request.get("transcript", row[1] or "")
        # original_transcript не перезаписываем, если не передан
        original_transcript = request.get("original_transcript", row[2])
        user_corrected = bool(request.get("user_corrected", True))
        conn.execute(
            "UPDATE notes SET transcript = ?, original_transcript = ?, user_corrected = ? WHERE id = ?",
            (transcript, original_transcript, int(user_corrected), note_id),
        )
        conn.commit()
        return {"status": "ok", "message": "Транскрипция сохранена", "id": note_id}
    finally:
        conn.close()


@app.put("/note/{note_id}")
async def update_note_by_id(note_id: int, request: dict):
    """Ручная правка одной заметки: PUT /note/{note_id}."""
    conn = db.init_db()
    try:
        cur = conn.execute(
            "SELECT id, transcript, original_transcript FROM notes WHERE id=?",
            (note_id,),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Заметка {note_id} не найдена")
        transcript = request.get("transcript", row[1] or "")
        original_transcript = request.get("original_transcript", row[2])
        user_corrected = bool(request.get("user_corrected", True))
        conn.execute(
            "UPDATE notes SET transcript = ?, original_transcript = ?, user_corrected = ? WHERE id = ?",
            (transcript, original_transcript, int(user_corrected), note_id),
        )
        conn.commit()
        # история правки заметки
        try:
            if (row[1] or "") != (transcript or ""):
                db.save_note_revision(conn, note_id, request.get("actor", "api"), row[1] or "", transcript or "")
        except Exception:
            pass
        return {"status": "ok", "message": "Транскрипция сохранена", "id": note_id}
    finally:
        conn.close()


@app.get("/note/{note_id}/history")
async def note_history(note_id: int, limit: int = 20):
    """История правок одной заметки."""
    conn = db.init_db()
    try:
        return {"note_id": note_id, "revisions": db.get_note_revisions(conn, note_id, limit=limit)}
    finally:
        conn.close()


@app.get("/days/{logical_date}/history")
async def day_history(logical_date: str, limit: int = 30):
    """История изменений дня (состояния ДО каждой перезаписи)."""
    conn = db.init_db()
    try:
        conn.execute("SELECT 1 FROM days WHERE logical_date=?", (logical_date,)).fetchone()
        revisions = db.get_day_revisions(conn, logical_date, limit=limit)
        # краткая сводка без полного JSON (для списка)
        brief = []
        for r in revisions:
            day = r.get("day") or {}
            brief.append({
                "id": r["id"],
                "created_at": r["created_at"],
                "source": r["source"],
                "micro_summary": day.get("micro_summary"),
                "day_color": day.get("day_color"),
                "mood": day.get("mood"),
                "energy": day.get("energy"),
            })
        return {"date": logical_date, "revisions": brief}
    finally:
        conn.close()


@app.post("/days/{logical_date}/revert/{revision_id}")
async def revert_day(logical_date: str, revision_id: int):
    """Откатить день к состоянию из ревизии."""
    conn = db.init_db()
    try:
        rev = db.get_day_revision(conn, revision_id)
        if not rev or rev["logical_date"] != logical_date:
            raise HTTPException(status_code=404, detail="Ревизия не найдена")
        day = rev["day"] or {}
        if not day:
            raise HTTPException(status_code=422, detail="Пустая ревизия")
        # сохраняем текущее состояние перед откатом
        cur = conn.execute("SELECT raw_json FROM days WHERE logical_date=?", (logical_date,)).fetchone()
        if cur:
            conn.execute(
                "INSERT INTO day_revisions (logical_date, created_at, source, raw_json) VALUES (?, ?, 'pre-revert', ?)",
                (logical_date, db.datetime_now_iso(), cur[0]),
            )
            conn.commit()
        day["date"] = logical_date
        # восстанавливаем связанные таблицы
        for table, cols, key in (
            ("games", ("title", "status", "with_whom", "impression"), "games"),
            ("expenses", ("item", "cost", "note"), "expenses"),
            ("health", ("topic", "details"), "health"),
        ):
            conn.execute(f"DELETE FROM {table} WHERE logical_date=?", (logical_date,))
            for item in day.get(key) or []:
                if not isinstance(item, dict):
                    continue
                vals = [item.get(c) for c in cols]
                conn.execute(
                    f"INSERT INTO {table} (logical_date, {','.join(cols)}) VALUES (?, {','.join('?' * len(cols))})",
                    (logical_date, *vals),
                )
        day["revision_source"] = "revert"
        day["manually_edited"] = 0
        db.upsert_day(conn, day)
        # помечаем текстовые заметки дня обработанными (чтобы пайплайн не перетёр откат)
        conn.execute(
            """INSERT OR IGNORE INTO processed_files (file_hash, logical_date, processed_at)
               SELECT file_hash, ?, ? FROM notes WHERE logical_date=? AND source='text'""",
            (logical_date, datetime.now().isoformat(), logical_date),
        )
        conn.commit()
        return {"status": "ok", "message": f"День {logical_date} откатан к ревизии {revision_id}"}
    finally:
        conn.close()


app.mount("/", StaticFiles(directory="web_app", html=True), name="web")


@app.get("/export/excel")
async def export_excel():
    """Скачать файл Excel с дневником."""
    excel_path = Path("output/diary.xlsx")
    if not excel_path.exists():
        raise HTTPException(status_code=404, detail="Excel файл не найден")
    return FileResponse(excel_path, filename="diary.xlsx", media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
