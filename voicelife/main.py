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
import json
import shutil
from datetime import datetime
from pathlib import Path
from typing import List

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.responses import JSONResponse, FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import uvicorn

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


def _ensure_dirs():
    INBOX.mkdir(exist_ok=True)
    ARCHIVE.mkdir(exist_ok=True)
    OUTPUT.mkdir(exist_ok=True)


def _save_upload(file: UploadFile) -> Path:
    _ensure_dirs()
    dest = INBOX / file.filename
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
async def upload(files: List[UploadFile] = File(...)):
    _ensure_dirs()
    saved = []
    for file in files:
        ext = Path(file.filename).suffix.lower()
        if ext not in {".m4a", ".mp3", ".wav", ".ogg", ".opus", ".aac"}:
            raise HTTPException(status_code=400, detail=f"Неподдерживаемый формат: {file.filename}")
        dest = _save_upload(file)
        saved.append({"filename": file.filename, "saved_as": str(dest)})
    return {"saved": saved, "count": len(saved)}


@app.post("/process")
async def process():
    result = _run_pipeline()
    return JSONResponse(content=result)


@app.get("/days")
async def get_days():
    conn = db.init_db()
    try:
        cur = conn.execute(
            "SELECT logical_date, day_color, micro_summary, needs_review, facts_to_check, dreams FROM days ORDER BY logical_date"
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
            })
        return {"days": days, "count": len(days)}
    finally:
        conn.close()


@app.get("/days/{logical_date}")
async def get_day(logical_date: str):
    conn = db.init_db()
    try:
        cur = conn.execute(
            "SELECT logical_date, day_color, micro_summary, wake_up, morning, afternoon, evening, hygiene, location, misc, needs_review, facts_to_check, dreams FROM days WHERE logical_date=?",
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
    """Сохраняет ручную правку транскрипции."""
    conn = db.init_db()
    try:
        transcript = request.get("transcript", "")
        original_transcript = request.get("original_transcript", "")
        user_corrected = request.get("user_corrected", False)
        conn.execute(
            "UPDATE notes SET transcript = ?, original_transcript = ?, user_corrected = ? WHERE logical_date = ?",
            (transcript, original_transcript, int(user_corrected), logical_date),
        )
        conn.commit()
        return {"status": "ok", "message": "Транскрипция сохранена"}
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
