import sqlite3
import json
from pathlib import Path

DB_PATH = Path('output/diary.db')

SCHEMA = '''
CREATE TABLE IF NOT EXISTS days (
  logical_date TEXT PRIMARY KEY,
  day_color TEXT,
  micro_summary TEXT,
  keywords TEXT,
  wake_up TEXT,
  morning TEXT,
  afternoon TEXT,
  evening TEXT,
  hygiene TEXT,
  location TEXT,
  misc TEXT,
  raw_json TEXT,
  updated_at TEXT,
  needs_review INTEGER DEFAULT 0,
  facts_to_check TEXT,
  dreams TEXT,
  strangers TEXT,
  mood INTEGER,
  energy INTEGER,
  review_reasons TEXT
);

CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  logical_date TEXT,
  title TEXT,
  status TEXT,
  with_whom TEXT,
  impression TEXT
);

CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  logical_date TEXT,
  item TEXT,
  cost REAL,
  note TEXT
);

CREATE TABLE IF NOT EXISTS health (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  logical_date TEXT,
  topic TEXT,
  details TEXT
);

CREATE TABLE IF NOT EXISTS processed_files (
  file_hash TEXT PRIMARY KEY,
  logical_date TEXT,
  processed_at TEXT
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_hash TEXT,
  filename TEXT,
  recorded_at TEXT,
  logical_date TEXT,
  transcript TEXT,
  original_transcript TEXT,
  user_corrected INTEGER DEFAULT 0,
  low_confidence INTEGER DEFAULT 0,
  is_dream INTEGER DEFAULT 0,
  source TEXT DEFAULT 'audio'
);

CREATE VIRTUAL TABLE IF NOT EXISTS days_fts USING fts5(
  logical_date, micro_summary, morning, afternoon, evening, misc,
  content='days', content_rowid='rowid'
);

CREATE TABLE IF NOT EXISTS process_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at TEXT,
  finished_at TEXT,
  status TEXT,              -- 'running' | 'ok' | 'error'
  what TEXT,                -- 'inbox' | 'day:2026-12-31'
  files_total INTEGER DEFAULT 0,
  files_ok INTEGER DEFAULT 0,
  days TEXT,                -- JSON-массив обработанных дней
  message TEXT,
  error TEXT
);

CREATE TABLE IF NOT EXISTS day_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  logical_date TEXT,
  created_at TEXT,
  source TEXT,              -- 'pipeline' | 'manual' | 'revert'
  raw_json TEXT             -- состояние дня ДО изменения
);

CREATE TABLE IF NOT EXISTS note_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  note_id INTEGER,
  created_at TEXT,
  actor TEXT,               -- 'web' | 'mobile' | 'api'
  before_transcript TEXT,
  after_transcript TEXT
);
'''


def fts_enabled(conn) -> bool:
    '''True, если таблица days_fts реально создана (FTS5 доступен).'''
    cur = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='days_fts'"
    )
    return cur.fetchone() is not None


def migrate_db(conn):
    '''Добавляет новые колонки в существующие таблицы (обратно совместимо).'''
    # notes: новые колонки
    for col_def in [
        ('original_transcript', 'TEXT'),
        ('user_corrected', 'INTEGER DEFAULT 0'),
        ('low_confidence', 'INTEGER DEFAULT 0'),
        ('filename', 'TEXT'),
        ('source', "TEXT DEFAULT 'audio'"),
    ]:
        col_name, col_type = col_def
        try:
            conn.execute(f'ALTER TABLE notes ADD COLUMN {col_name} {col_type}')
        except sqlite3.OperationalError:
            # колонка уже существует — пропускаем
            pass
    # days: новые колонки
    try:
        conn.execute('ALTER TABLE days ADD COLUMN strangers TEXT')
    except sqlite3.OperationalError:
        pass
    for _col, _type in (('mood', 'INTEGER'), ('energy', 'INTEGER'), ('review_reasons', 'TEXT'), ('manually_edited', 'INTEGER DEFAULT 0')):
        try:
            conn.execute(f'ALTER TABLE days ADD COLUMN {_col} {_type}')
        except sqlite3.OperationalError:
            pass
    conn.commit()


def init_db():
    DB_PATH.parent.mkdir(exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10)
    # WAL + busy_timeout: снижают шансы «database is locked» при параллельных запросах
    try:
        conn.execute('PRAGMA journal_mode=WAL')
        conn.execute('PRAGMA busy_timeout=5000')
    except sqlite3.Error:
        pass
    conn.executescript(SCHEMA)
    migrate_db(conn)
    # Зависшие «running» записи (сервер упал/перезапустился) → помечаем как ошибку
    try:
        conn.execute(
            "UPDATE process_log SET status='error', error='прервано (сервер перезапущен)', "
            "finished_at=COALESCE(finished_at, started_at) WHERE status='running'"
        )
    except sqlite3.Error:
        pass
    conn.commit()
    return conn


def is_processed(conn, file_hash: str) -> bool:
    cur = conn.execute(
        "SELECT 1 FROM processed_files WHERE file_hash=?", (file_hash,)
    )
    return cur.fetchone() is not None


def save_note(
    conn,
    file_hash: str,
    recorded_at: str,
    logical_date: str,
    transcript: str,
    avg_logprob: float | None = None,
    no_speech_prob: float | None = None,
    low_confidence: bool = False,
    is_dream: bool = False,
    original_transcript: str | None = None,
    user_corrected: bool = False,
    filename: str | None = None,
    source: str = "audio",
):
    """Сохраняет заметку. Защита от дублей: если заметка с таким file_hash
    уже есть — обновляем её, а не вставляем вторую копию.

    source: 'audio' (Whisper) или 'text' (текстовый ввод).
    """
    cur = conn.execute("SELECT id FROM notes WHERE file_hash=?", (file_hash,))
    row = cur.fetchone()
    if row:
        conn.execute(
            "UPDATE notes SET recorded_at=?, logical_date=?, transcript=?, low_confidence=?, is_dream=?, filename=?, source=? WHERE id=?",
            (
                recorded_at,
                logical_date,
                transcript,
                int(low_confidence),
                int(is_dream),
                filename,
                source,
                row[0],
            ),
        )
        conn.commit()
        return

    conn.execute(
        """INSERT INTO notes
           (file_hash, filename, recorded_at, logical_date, transcript,
            original_transcript, user_corrected, low_confidence, is_dream, source)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            file_hash,
            filename,
            recorded_at,
            logical_date,
            transcript,
            original_transcript or transcript,
            int(user_corrected),
            int(low_confidence),
            int(is_dream),
            source,
        ),
    )
    conn.commit()


def upsert_day(conn, day_json: dict):
    """Создаёт/обновляет день. Перед перезаписью существующего дня сохраняет
    его предыдущее состояние в day_revisions (история изменений).

    manually_edited берётся из day_json (если не задано — берётся из БД/0).
    """
    ld = day_json.get("date")
    prev = conn.execute("SELECT raw_json, manually_edited FROM days WHERE logical_date=?", (ld,)).fetchone()
    if prev:
        source = day_json.get("revision_source", "pipeline")
        conn.execute(
            "INSERT INTO day_revisions (logical_date, created_at, source, raw_json) VALUES (?, ?, ?, ?)",
            (ld, datetime_now_iso(), source, prev[0]),
        )
        # ограничим историю: держим последние 30 ревизий на день
        conn.execute(
            """DELETE FROM day_revisions WHERE logical_date=? AND id NOT IN (
                   SELECT id FROM day_revisions WHERE logical_date=? ORDER BY id DESC LIMIT 30)""",
            (ld, ld),
        )
    manually_edited = int(day_json.get("manually_edited", prev[1] if prev else 0) or 0)
    conn.execute(
        """INSERT INTO days
           (logical_date, day_color, micro_summary, keywords, wake_up,
            morning, afternoon, evening, hygiene, location, misc,
            raw_json, updated_at, needs_review, facts_to_check, dreams, strangers, mood, energy, review_reasons, manually_edited)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(logical_date) DO UPDATE SET
            day_color=excluded.day_color,
            micro_summary=excluded.micro_summary,
            keywords=excluded.keywords,
            wake_up=excluded.wake_up,
            morning=excluded.morning,
            afternoon=excluded.afternoon,
            evening=excluded.evening,
            hygiene=excluded.hygiene,
            location=excluded.location,
            misc=excluded.misc,
            raw_json=excluded.raw_json,
            updated_at=excluded.updated_at,
            needs_review=excluded.needs_review,
            facts_to_check=excluded.facts_to_check,
            dreams=excluded.dreams,
            strangers=excluded.strangers,
            mood=excluded.mood,
            energy=excluded.energy,
            review_reasons=excluded.review_reasons,
            manually_edited=excluded.manually_edited""",
        (
            day_json.get("date"),
            day_json.get("day_color"),
            day_json.get("micro_summary"),
            json.dumps(day_json.get("keywords", []), ensure_ascii=False),
            json.dumps(day_json.get("wake_up"), ensure_ascii=False),
            day_json.get("morning"),
            day_json.get("afternoon"),
            day_json.get("evening"),
            json.dumps(day_json.get("hygiene", []), ensure_ascii=False),
            day_json.get("location"),
            day_json.get("misc"),
            json.dumps(day_json, ensure_ascii=False),
            day_json.get("updated_at", ""),
            int(day_json.get("needs_review", False)),
            json.dumps(day_json.get("facts_to_check", []), ensure_ascii=False),
            json.dumps(day_json.get("dreams", []), ensure_ascii=False),
            json.dumps(day_json.get("strangers", []), ensure_ascii=False),
            day_json.get("mood"),
            day_json.get("energy"),
            json.dumps(day_json.get("review_reasons", []), ensure_ascii=False),
            manually_edited,
        ),
    )
    conn.commit()


def mark_processed(conn, file_hash: str, logical_date: str, processed_at: str):
    conn.execute(
        "INSERT OR IGNORE INTO processed_files (file_hash, logical_date, processed_at) VALUES (?, ?, ?)",
        (file_hash, logical_date, processed_at),
    )
    conn.commit()


# --- История изменений, журнал обработок, ревизии ---

def datetime_now_iso() -> str:
    from datetime import datetime
    return datetime.now().isoformat(timespec="seconds")


def log_process_start(conn, what: str, files_total: int = 0) -> int:
    cur = conn.execute(
        "INSERT INTO process_log (started_at, status, what, files_total) VALUES (?, 'running', ?, ?)",
        (datetime_now_iso(), what, files_total),
    )
    conn.commit()
    return cur.lastrowid


def log_process_finish(conn, log_id: int, status: str, files_ok: int = 0, days=None, message: str = "", error: str = ""):
    conn.execute(
        "UPDATE process_log SET finished_at=?, status=?, files_ok=?, days=?, message=?, error=? WHERE id=?",
        (
            datetime_now_iso(),
            status,
            files_ok,
            json.dumps(days or [], ensure_ascii=False),
            message,
            (error or "")[:4000] or None,
            log_id,
        ),
    )
    conn.commit()


def get_process_log(conn, limit: int = 20) -> list[dict]:
    cur = conn.execute(
        "SELECT id, started_at, finished_at, status, what, files_total, files_ok, days, message, error "
        "FROM process_log ORDER BY id DESC LIMIT ?",
        (limit,),
    )
    out = []
    for r in cur.fetchall():
        out.append({
            "id": r[0], "started_at": r[1], "finished_at": r[2], "status": r[3], "what": r[4],
            "files_total": r[5], "files_ok": r[6],
            "days": json.loads(r[7]) if r[7] else [], "message": r[8], "error": r[9],
        })
    return out


def get_day_revisions(conn, logical_date: str, limit: int = 30) -> list[dict]:
    cur = conn.execute(
        "SELECT id, created_at, source, raw_json FROM day_revisions WHERE logical_date=? ORDER BY id DESC LIMIT ?",
        (logical_date, limit),
    )
    out = []
    for r in cur.fetchall():
        try:
            raw = json.loads(r[3]) if r[3] else {}
        except Exception:
            raw = {}
        out.append({"id": r[0], "created_at": r[1], "source": r[2], "day": raw})
    return out


def get_day_revision(conn, revision_id: int):
    cur = conn.execute(
        "SELECT id, logical_date, created_at, source, raw_json FROM day_revisions WHERE id=?",
        (revision_id,),
    )
    r = cur.fetchone()
    if not r:
        return None
    try:
        raw = json.loads(r[4]) if r[4] else {}
    except Exception:
        raw = {}
    return {"id": r[0], "logical_date": r[1], "created_at": r[2], "source": r[3], "day": raw}


def save_note_revision(conn, note_id: int, actor: str, before: str, after: str):
    conn.execute(
        "INSERT INTO note_revisions (note_id, created_at, actor, before_transcript, after_transcript) "
        "VALUES (?, ?, ?, ?, ?)",
        (note_id, datetime_now_iso(), actor, before or "", after or ""),
    )
    conn.commit()


def get_note_revisions(conn, note_id: int, limit: int = 20) -> list[dict]:
    cur = conn.execute(
        "SELECT id, created_at, actor, before_transcript, after_transcript FROM note_revisions "
        "WHERE note_id=? ORDER BY id DESC LIMIT ?",
        (note_id, limit),
    )
    return [
        {"id": r[0], "created_at": r[1], "actor": r[2], "before": r[3], "after": r[4]}
        for r in cur.fetchall()
    ]

