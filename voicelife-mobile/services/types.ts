// Типы данных, повторяющие контракт бэкенда VoiceLife (main.py)

export type DayColor = 'green' | 'blue' | 'yellow' | 'red';

export interface WakeUp {
  time?: string | null;
  sleep_quality?: string | null;
  notes?: string | null;
}

export interface Game {
  title: string;
  status?: string | null;
  with_whom?: string | null;
  impression?: string | null;
}

export interface Expense {
  item: string;
  cost?: number | null;
  note?: string | null;
}

export interface HealthItem {
  topic: string;
  details?: string | null;
}

export interface Stranger {
  who: string;
  context?: string | null;
}

export interface Dream {
  text: string;
  lucid?: boolean | null;
  emotions?: string | null;
}

/** Элемент списка дней: GET /days возвращает только эти поля. */
export interface DaySummary {
  date: string;
  day_color: DayColor | string;
  micro_summary: string | null;
  needs_review: boolean;
  facts_to_check: string[];
  dreams: Dream[];
  strangers: Stranger[];
  keywords: string[];
  mood?: number | null;
  energy?: number | null;
  review_reasons?: string[];
}

/** Полная карточка дня: GET /days/{date}. */
export interface DayDetail {
  date: string;
  day_color: DayColor | string;
  micro_summary: string | null;
  wake_up: WakeUp | null;
  morning: string | null;
  afternoon: string | null;
  evening: string | null;
  hygiene: string[];
  location: string | null;
  strangers: Stranger[];
  keywords: string[];
  mood?: number | null;
  energy?: number | null;
  review_reasons?: string[];
  misc: string | null;
  needs_review: boolean;
  facts_to_check: string[];
  dreams: Dream[];
  games: Game[];
  expenses: Expense[];
  health: HealthItem[];
}

export interface DayAudio {
  file_hash: string;
  filename: string;
  url: string;
}

export interface NoteItem {
  id: number;
  logical_date: string;
  transcript: string;
  original_transcript: string;
  user_corrected: boolean;
  low_confidence: boolean;
  source?: 'audio' | 'text' | string;
}

/** Результат серверного поиска GET /days/search */
export interface SearchResult {
  date: string;
  source: 'day' | 'note' | string;
  snippet: string;
  note_id?: number;
  recorded_at?: string;
  note_source?: string;
}

export interface UploadResult {
  saved: { filename: string | null; saved_as: string }[];
  count: number;
  status?: string;
  message?: string;
}

export interface ProcessResult {
  processed: number;
  days?: string[];
  dreams?: number;
  low_confidence?: number;
  message?: string;
}

/** Запись журнала обработок (GET /process/log) */
export interface ProcessLogEntry {
  id: number;
  started_at: string | null;
  finished_at: string | null;
  status: 'running' | 'ok' | 'error' | string;
  what: string | null;
  files_total: number;
  files_ok: number;
  days: string[];
  message: string | null;
  error: string | null;
}

/** Элемент истории изменений дня (GET /days/{date}/history) */
export interface DayHistoryItem {
  id: number;
  created_at: string;
  source: string;
  micro_summary: string | null;
  day_color: string | null;
  mood: number | null;
  energy: number | null;
}

export type PendingStatus = 'QUEUED' | 'SENDING' | 'SENT' | 'ERROR';

export interface PendingNote {
  id: number;
  file_path: string;
  recorded_at: string; // ISO-строка локального времени
  file_name: string;
  status: PendingStatus;
  error: string | null;
}
