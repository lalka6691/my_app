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
  dreams TEXT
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
  recorded_at TEXT,
  logical_date TEXT,
  transcript TEXT,
  original_transcript TEXT,
  user_corrected INTEGER DEFAULT 0,
  low_confidence INTEGER DEFAULT 0,
  is_dream INTEGER DEFAULT 0
);

CREATE VIRTUAL TABLE IF NOT EXISTS days_fts USING fts5(
  logical_date, micro_summary, morning, afternoon, evening, misc,
  content='days', content_rowid='rowid'
);
'''


def migrate_db(conn):
    '''Добавляет новые колонки в существующие таблицы (обратно совместимо).'''
    # notes: новые колонки
    for col_def in [
        ('original_transcript', 'TEXT'),
        ('user_corrected', 'INTEGER DEFAULT 0'),
        ('low_confidence', 'INTEGER DEFAULT 0'),
    ]:
        col_name, col_type = col_def
        try:
            conn.execute(f'ALTER TABLE notes ADD COLUMN {col_name} {col_type}')
        except sqlite3.OperationalError:
            # колонка уже существует — пропускаем
            pass
    conn.commit()


def init_db():
    DB_PATH.parent.mkdir(exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.executescript(SCHEMA)
    migrate_db(conn)
    conn.commit()
    return conn
