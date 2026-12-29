// Локальная очередь записей на SQLite (expo-sqlite).

import * as SQLite from 'expo-sqlite';
import type { PendingNote, PendingStatus } from './types';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('voicelife.db');
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS pending_notes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          file_path TEXT NOT NULL,
          file_name TEXT NOT NULL,
          recorded_at TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'QUEUED',
          error TEXT
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

export async function insertPendingNote(
  filePath: string,
  fileName: string,
  recordedAt: string,
): Promise<number> {
  const db = await getDb();
  const result = await db.runAsync(
    'INSERT INTO pending_notes (file_path, file_name, recorded_at, status) VALUES (?, ?, ?, ?)',
    filePath,
    fileName,
    recordedAt,
    'QUEUED',
  );
  return result.lastInsertRowId;
}

export async function getAllPendingNotes(): Promise<PendingNote[]> {
  const db = await getDb();
  return db.getAllAsync<PendingNote>('SELECT * FROM pending_notes ORDER BY id DESC');
}

export async function getQueuedPendingNotes(): Promise<PendingNote[]> {
  const db = await getDb();
  return db.getAllAsync<PendingNote>(
    "SELECT * FROM pending_notes WHERE status IN ('QUEUED', 'ERROR') ORDER BY id ASC",
  );
}

export async function updatePendingStatus(id: number, status: PendingStatus, error: string | null = null) {
  const db = await getDb();
  await db.runAsync('UPDATE pending_notes SET status = ?, error = ? WHERE id = ?', status, error, id);
}

export async function deletePendingNote(id: number) {
  const db = await getDb();
  await db.runAsync('DELETE FROM pending_notes WHERE id = ?', id);
}
