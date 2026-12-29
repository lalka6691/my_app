// HTTP-клиент к серверу VoiceLife (FastAPI).

import { getApiBase } from './config';
import type {
  DayAudio,
  DayDetail,
  DaySummary,
  NoteItem,
  ProcessResult,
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

export async function updateNote(
  date: string,
  payload: { transcript: string; original_transcript: string; user_corrected: boolean },
): Promise<void> {
  await request('/notes/' + encodeURIComponent(date), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function updateDay(date: string, payload: Partial<DayDetail>): Promise<void> {
  await request('/days/' + encodeURIComponent(date), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

/** Загрузка одного аудиофайла: поле `file` + опциональный `recorded_at`. */
export async function uploadAudio(
  filePath: string,
  fileName: string,
  recordedAt: string,
): Promise<UploadResult> {
  const form = new FormData();
  form.append('file', {
    uri: filePath,
    name: fileName,
    type: 'audio/mp4',
  } as unknown as Blob);
  form.append('recorded_at', recordedAt);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  try {
    const res = await fetch(getApiBase() + '/upload', {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new ApiError(res.status, text || 'HTTP ' + res.status);
    return JSON.parse(text) as UploadResult;
  } finally {
    clearTimeout(timer);
  }
}

/** Запуск пайплайна Whisper → LLM → SQLite → Excel. Может идти долго. */
export async function processInbox(): Promise<ProcessResult> {
  return request<ProcessResult>('/process', { method: 'POST' }, 30 * 60 * 1000);
}
