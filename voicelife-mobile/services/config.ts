// Настройки приложения: адрес сервера VoiceLife (ПК в локальной сети).

import AsyncStorage from '@react-native-async-storage/async-storage';

export const DEFAULT_API_BASE = 'http://192.168.3.2:8000';
const STORAGE_KEY = 'voicelife.apiBase';

let cachedBase: string | null = null;

export async function loadApiBase(): Promise<string> {
  if (cachedBase) return cachedBase;
  const saved = await AsyncStorage.getItem(STORAGE_KEY);
  cachedBase = saved && saved.trim() ? saved.trim() : DEFAULT_API_BASE;
  return cachedBase;
}

export function getApiBase(): string {
  return cachedBase ?? DEFAULT_API_BASE;
}

export async function setApiBase(value: string): Promise<string> {
  const normalized = value.trim().replace(/\/+$/, '');
  const next = normalized || DEFAULT_API_BASE;
  cachedBase = next;
  await AsyncStorage.setItem(STORAGE_KEY, next);
  return next;
}

/** Абсолютный URL аудио по относительному пути с сервера (`/audio/<hash>`). */
export function absoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return getApiBase() + (path.startsWith('/') ? path : '/' + path);
}
