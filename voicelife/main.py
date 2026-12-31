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


def _run_pipeline() -> dict:
    conn = db.init_db()
    try:
        audio_exts = {".m4a", ".mp3", ".wav", ".ogg", ".opus", ".aac"}
        files = [p for p in INBOX.iterdir() if p.suffix.lower() in audio_exts]
        if not files:
            return {"processed": 0, "message": "Нет файлов в inbox/"}

        if not process_folder.ensure_ollama_running():
            raise HTTPException(
                status_code=503,
                detail="Ollama не запущена и не удалось её запустить. Запустите Ollama (меню Пуск) и повторите.",
            )

        by_date = process_folder.transcribe_all(conn, files)

        total_dreams = 0
        total_low_conf = 0
        for ld, notes in sorted(by_date.items()):
            day_json = process_folder.structure_day(ld, notes)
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

        conn.close()
        return {
            "processed": len(files),
            "days": list(by_date.keys()),
            "dreams": total_dreams,
            "low_confidence": total_low_conf,
            "message": f"Обработано {len(files)} файлов, дней: {len(by_date)}",
        }
    except HTTPException:
        try:
            conn.close()
        except Exception:
            pass
        raise
    except Exception as e:
        try:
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
def process():
    """Запуск пайплайна. Обычный def — FastAPI выполнит в threadpool,
    чтобы сервер не переставал отвечать на /days на время Whisper/LLM."""
    result = _run_pipeline()
    return JSONResponse(content=result)


@app.get("/days")
async def get_days():
    conn = db.init_db()
    try:
        cur = conn.execute(
            "SELECT logical_date, day_color, micro_summary, needs_review, facts_to_check, dreams, strangers, keywords, mood, energy, review_reasons FROM days ORDER BY logical_date"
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
            })
        return {"days": days, "count": len(days)}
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
            "SELECT logical_date, day_color, micro_summary, wake_up, morning, afternoon, evening, hygiene, location, misc, needs_review, facts_to_check, dreams, strangers, keywords, mood, energy, review_reasons FROM days WHERE logical_date=?",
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


@app.get("/notes/{logical_date}")
async def get_notes(logical_date: str):
    """Возвращает список оригинальных транскрипций для дня."""
    conn = db.init_db()
    try:
        cur = conn.execute(
            "SELECT id, logical_date, transcript, original_transcript, user_corrected, low_confidence FROM notes WHERE logical_date=?",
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
        return {"status": "ok", "message": "Транскрипция сохранена", "id": note_id}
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
