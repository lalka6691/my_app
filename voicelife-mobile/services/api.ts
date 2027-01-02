// HTTP-клиент к серверу VoiceLife (FastAPI).

import { File, UploadTask, UploadType } from 'expo-file-system';
import { getApiBase } from './config';
import type {
  DayAudio,
  DayDetail,
  DayHistoryItem,
  DaySummary,
  NoteItem,
  ProcessLogEntry,
  ProcessResult,
  SearchResult,
  UploadResult,
} from './types';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = 15000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(getApiBase() + path, { ...init, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) {
      let detail = text;
      try {
        const parsed = JSON.parse(text);
        detail = parsed.detail ?? text;
      } catch {
        // тело не JSON — оставляем как есть
      }
      throw new ApiError(res.status, typeof detail === 'string' ? detail : JSON.stringify(detail));
    }
    return (text ? JSON.parse(text) : undefined) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkHealth(): Promise<boolean> {
  try {
    const data = await request<{ status: string }>('/health', undefined, 5000);
    return data?.status === 'ok';
  } catch {
    return false;
  }
}

export async function getDays(): Promise<DaySummary[]> {
  const data = await request<{ days: DaySummary[]; count: number }>('/days');
  return data.days ?? [];
}

export async function getDay(date: string): Promise<DayDetail> {
  return request<DayDetail>('/days/' + encodeURIComponent(date));
}

export async function getDayAudio(date: string): Promise<DayAudio[]> {
  const data = await request<{ audio: DayAudio[] }>('/days/' + encodeURIComponent(date) + '/audio');
  return data.audio ?? [];
}

export async function getNotes(date: string): Promise<NoteItem[]> {
  const data = await request<{ notes: NoteItem[] }>('/notes/' + encodeURIComponent(date));
  return data.notes ?? [];
}

/** Ручная правка ОДНОЙ заметки (по id). Раньше PUT /notes/{date} перезаписывал все заметки дня. */
export async function updateNote(
  noteId: number,
  payload: { transcript: string; original_transcript?: string; user_corrected?: boolean },
): Promise<void> {
  await request('/note/' + noteId, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: noteId, ...payload }),
  });
}

export async function updateDay(date: string, payload: Partial<DayDetail>): Promise<void> {
  await request('/days/' + encodeURIComponent(date), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

/** Загрузка одного аудиофайла: поле `file` + опциональный `recorded_at`.
 *
 * Используется нативный UploadTask из expo-file-system: fetch+FormData с
 * file:// URI в React Native/Expo Go не отправляет тело запроса.
 */
export async function uploadAudio(
  filePath: string,
  fileName: string,
  recordedAt: string,
): Promise<UploadResult> {
  const file = new File(filePath);
  if (!file.exists) {
    throw new ApiError(0, `Файл записи не найден: ${fileName}`);
  }
  const task = new UploadTask(file, getApiBase() + '/upload', {
    httpMethod: 'POST',
    uploadType: UploadType.MULTIPART,
    fieldName: 'file',
    mimeType: 'audio/mp4',
    parameters: { recorded_at: recordedAt },
  });
  const res = await task.uploadAsync();
  if (res.status < 200 || res.status >= 300) {
    throw new ApiError(res.status, res.body || 'HTTP ' + res.status);
  }
  return JSON.parse(res.body) as UploadResult;
}

/** Запуск пайплайна Whisper → LLM → SQLite → Excel. Может идти долго. */
export async function processInbox(): Promise<ProcessResult> {
  return request<ProcessResult>('/process', { method: 'POST' }, 30 * 60 * 1000);
}

/** Добавляет текстовую заметку (без Whisper). recording: локальное ISO время. */
export async function addTextNote(
  text: string,
  recordedAt?: string,
): Promise<{ status: string; id: number | null; logical_date: string; recorded_at: string }> {
  return request('/notes/text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, ...(recordedAt ? { recorded_at: recordedAt } : {}) }),
  });
}

/** Перестроить один день по его заметкам: POST /process?date=YYYY-MM-DD */
export async function processDay(date: string): Promise<ProcessResult> {
  return request<ProcessResult>('/process?date=' + encodeURIComponent(date), { method: 'POST' }, 30 * 60 * 1000);
}

/** Журнал последних обработок. */
export async function getProcessLog(limit = 10): Promise<{ log: ProcessLogEntry[]; last_error: ProcessLogEntry | null }> {
  return request('/process/log?limit=' + limit);
}

/** История изменений дня. */
export async function getDayHistory(date: string): Promise<DayHistoryItem[]> {
  const data = await request<{ date: string; revisions: DayHistoryItem[] }>('/days/' + encodeURIComponent(date) + '/history');
  return data.revisions ?? [];
}

/** Откатить день к ревизии. */
export async function revertDay(date: string, revisionId: number): Promise<void> {
  await request('/days/' + encodeURIComponent(date) + '/revert/' + revisionId, { method: 'POST' });
}

/** Серверный полнотекстовый поиск по дням и полным транскриптам (notes.transcript). */
export async function searchDays(q: string): Promise<SearchResult[]> {
  const data = await request<{ q: string; results: SearchResult[]; count: number }>(
    '/days/search?q=' + encodeURIComponent(q),
  );
  return data.results ?? [];
}
