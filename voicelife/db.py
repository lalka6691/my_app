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
    for _col, _type in (('mood', 'INTEGER'), ('energy', 'INTEGER'), ('review_reasons', 'TEXT')):
        try:
            conn.execute(f'ALTER TABLE days ADD COLUMN {_col} {_type}')
        except sqlite3.OperationalError:
            pass
    conn.commit()


def init_db():
    DB_PATH.parent.mkdir(exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.executescript(SCHEMA)
    migrate_db(conn)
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
    conn.execute(
        """INSERT INTO days
           (logical_date, day_color, micro_summary, keywords, wake_up,
            morning, afternoon, evening, hygiene, location, misc,
            raw_json, updated_at, needs_review, facts_to_check, dreams, strangers, mood, energy, review_reasons)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
            review_reasons=excluded.review_reasons""",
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
        ),
    )
    conn.commit()


def mark_processed(conn, file_hash: str, logical_date: str, processed_at: str):
    conn.execute(
        "INSERT OR IGNORE INTO processed_files (file_hash, logical_date, processed_at) VALUES (?, ?, ?)",
        (file_hash, logical_date, processed_at),
    )
    conn.commit()

