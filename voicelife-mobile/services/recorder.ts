// Запись голоса: expo-audio → .m4a в documentDirectory/recordings/.

import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { RecordingPresets, setAudioModeAsync } from 'expo-audio';

const RECORDINGS_DIR = 'recordings';

/** Формат записи: .m4a (MPEG-4/AAC) — как в Android-версии, сервер принимает .m4a. */
export function getRecorderOptions() {
  return RecordingPresets.HIGH_QUALITY;
}

/** Включает режим аудиосессии для записи. */
export async function enableRecordingMode(): Promise<void> {
  await setAudioModeAsync({
    allowsRecording: true,
    playsInSilentMode: true,
  });
}

/** Отключает режим записи (возвращает обычное воспроизведение). */
export async function disableRecordingMode(): Promise<void> {
  await setAudioModeAsync({ allowsRecording: false });
}

/** Папка для записанных файлов (создаётся при необходимости). */
export function ensureRecordingsDir(): Directory {
  const dir = new Directory(Paths.document, RECORDINGS_DIR);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

/** Имя файла в стиле Android-версии: voice_yyyyMMdd_HHmmss.m4a */
export function makeFileName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `voice_${stamp}.m4a`;
}

function sanitizeUri(uri: string): string {
  // expo-audio может вернуть file:///... — File принимает и URI, и путь
  return Platform.OS === 'web' ? uri : uri;
}

/**
 * После остановки записи копирует временный файл рекордера в постоянную папку
 * recordings/ и возвращает путь для отправки (file://...).
 */
export async function saveRecording(sourceUri: string, recordedAt: Date): Promise<{ path: string; name: string }> {
  const dir = ensureRecordingsDir();
  const name = makeFileName(recordedAt);
  const destination = new File(dir, name);
  if (destination.exists) {
    destination.delete();
  }
  const source = new File(sanitizeUri(sourceUri));
  await source.copy(destination);
  return { path: destination.uri, name };
}

/** Удаляет локальный файл записи (после успешной отправки). */
export function deleteRecording(fileUri: string): void {
  try {
    const file = new File(fileUri);
    if (file.exists) file.delete();
  } catch {
    // игнорируем — файл мог быть уже удалён
  }
}
