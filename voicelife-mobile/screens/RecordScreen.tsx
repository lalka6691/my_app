import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { addTextNote, checkHealth, getProcessLog, processInbox, uploadAudio } from '../services/api';
import {
  deletePendingNote,
  getAllPendingNotes,
  getQueuedPendingNotes,
  insertPendingNote,
  updatePendingStatus,
} from '../services/db';
import {
  deleteRecording,
  disableRecordingMode,
  enableRecordingMode,
  saveRecording,
} from '../services/recorder';
import { formatRecordedAt, formatTimer, toLocalIso } from '../services/format';
import type { PendingNote } from '../services/types';
import type { RootStackParamList } from '../services/navigation';
import { colors } from '../services/theme';
import { recordStyles as styles } from './RecordScreen.styles';

type Props = NativeStackScreenProps<RootStackParamList, 'Record'>;

const STATUS_ICON: Record<string, string> = {
  QUEUED: '🕒',
  SENDING: '📤',
  SENT: '✅',
  ERROR: '❌',
};

const STATUS_COLOR: Record<string, string> = {
  QUEUED: colors.warning,
  SENDING: colors.accent,
  SENT: colors.success,
  ERROR: colors.danger,
};

export default function RecordScreen({ navigation }: Props) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 500);

  const [pendingNotes, setPendingNotes] = useState<PendingNote[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [textNote, setTextNote] = useState('');
  const [isSendingText, setIsSendingText] = useState(false);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [statusLine, setStatusLine] = useState('Готово к записи');
  const [lastError, setLastError] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const recordingStartedAt = useRef<Date | null>(null);

  const refresh = useCallback(async () => {
    setPendingNotes(await getAllPendingNotes());
  }, []);

  const ping = useCallback(async () => {
    const ok = await checkHealth();
    setServerOnline(ok);
    if (ok) {
      try {
        const res = await getProcessLog(1);
        setLastError(res.last_error ? `${res.last_error.what || ''}: ${res.last_error.error || ''}` : null);
      } catch {
        // журнал недоступен — не критично
      }
    }
  }, []);

  async function retryProcess() {
    setIsRetrying(true);
    try {
      const res = await processInbox();
      Alert.alert('Готово', res.message ?? 'Обработка завершена');
      await ping();
    } catch (e) {
      Alert.alert('Ошибка обработки', e instanceof Error ? e.message : String(e));
      await ping();
    } finally {
      setIsRetrying(false);
    }
  }

  async function startRecording() {
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Нет доступа к микрофону', 'Разрешите запись звука в настройках приложения.');
        return;
      }
      await enableRecordingMode();
      await recorder.prepareToRecordAsync();
      recorder.record();
      recordingStartedAt.current = new Date();
      setStatusLine('Запись в процессе…');
    } catch (e) {
      Alert.alert('Ошибка записи', e instanceof Error ? e.message : String(e));
      setStatusLine('Готово к записи');
    }
  }

  async function stopRecording() {
    try {
      await recorder.stop();
      const uri = recorder.uri;
      const recordedAt = recordingStartedAt.current ?? new Date();
      recordingStartedAt.current = null;
      if (uri) {
        const saved = await saveRecording(uri, recordedAt);
        await insertPendingNote(saved.path, saved.name, toLocalIso(recordedAt));
        await refresh();
        setStatusLine('Запись сохранена в очередь');
      } else {
        setStatusLine('Запись не сохранилась (нет uri)');
      }
    } catch (e) {
      Alert.alert('Ошибка остановки', e instanceof Error ? e.message : String(e));
      setStatusLine('Готово к записи');
    } finally {
      await disableRecordingMode().catch(() => {});
    }
  }

  async function sendAll() {
    setIsUploading(true);
    setStatusLine('Отправка на сервер…');
    try {
      const online = await checkHealth();
      setServerOnline(online);
      if (!online) {
        Alert.alert(
          'Сервер недоступен',
          'Проверьте, что ПК с VoiceLife включён и телефон в той же Wi-Fi сети. Адрес сервера можно изменить в настройках.',
        );
        return;
      }
      const queued = await getQueuedPendingNotes();
      for (const note of queued) {
        await updatePendingStatus(note.id, 'SENDING');
        await refresh();
        try {
          await uploadAudio(note.file_path, note.file_name, note.recorded_at);
          await updatePendingStatus(note.id, 'SENT');
          deleteRecording(note.file_path);
        } catch (e) {
          await updatePendingStatus(note.id, 'ERROR', e instanceof Error ? e.message : String(e));
        }
        await refresh();
      }
      setStatusLine('Отправка завершена');
    } finally {
      setIsUploading(false);
      await refresh();
    }
  }

  async function sendTextNote() {
    const text = textNote.trim();
    if (!text) return;
    setIsSendingText(true);
    try {
      const online = await checkHealth();
      setServerOnline(online);
      if (!online) {
        Alert.alert('Сервер недоступен', 'Проверьте, что ПК с VoiceLife включён и телефон в той же сети.');
        return;
      }
      const res = await addTextNote(text);
      setTextNote('');
      setStatusLine(`Заметка сохранена на ${res.logical_date}`);
    } catch (e) {
      Alert.alert('Ошибка', e instanceof Error ? e.message : String(e));
    } finally {
      setIsSendingText(false);
    }
  }

  async function removeNote(note: PendingNote) {
    deleteRecording(note.file_path);
    await deletePendingNote(note.id);
    await refresh();
  }

  const isRecording = recorderState.isRecording;
  const elapsed = recorderState.durationMillis ?? 0;

  useEffect(() => {
    refresh().catch(() => {});
    ping();
  }, [refresh, ping]);

  return (
    <View style={styles.container}>
      <View style={styles.serverRow}>
        <View style={[styles.dot, { backgroundColor: serverOnline ? colors.success : colors.danger }]} />
        <Text style={styles.serverText}>
          {serverOnline === null ? 'Проверка сервера…' : serverOnline ? 'Сервер доступен' : 'Сервер недоступен'}
        </Text>
        <Pressable onPress={ping} style={styles.linkBtn}>
          <Text style={styles.linkBtnText}>Проверить</Text>
        </Pressable>
      </View>

      <Pressable
        onPress={isRecording ? stopRecording : startRecording}
        style={[styles.micButton, { backgroundColor: isRecording ? colors.danger : colors.success }]}
      >
        <Text style={styles.micIcon}>🎤</Text>
        <Text style={styles.micLabel}>{isRecording ? 'Стоп' : 'Записать'}</Text>
      </Pressable>

      {isRecording && <Text style={styles.timer}>{formatTimer(elapsed)}</Text>}
      <Text style={styles.statusLine}>{statusLine}</Text>

      {lastError ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText} numberOfLines={2}>⚠ Последняя обработка: {lastError}</Text>
          <Pressable onPress={retryProcess} disabled={isRetrying} style={[styles.errorBtn, isRetrying && styles.actionBtnDisabled]}>
            <Text style={styles.actionBtnText}>{isRetrying ? '…' : 'Повторить'}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.actionsRow}>
        <Pressable
          onPress={sendAll}
          disabled={
            isUploading || isRecording || !pendingNotes.some((n) => n.status === 'QUEUED' || n.status === 'ERROR')
          }
          style={[styles.actionBtn, (isUploading || isRecording) && styles.actionBtnDisabled]}
        >
          <Text style={styles.actionBtnText}>{isUploading ? 'Отправка…' : 'Отправить все'}</Text>
        </Pressable>
        <Pressable
          onPress={() => navigation.navigate('Settings')}
          style={[styles.actionBtn, styles.actionBtnAlt]}
        >
          <Text style={styles.actionBtnText}>Настройки</Text>
        </Pressable>
      </View>

      {/* Текстовая заметка с телефона — временно скрыта: пока текстовые заметки
          вводятся только с ПК (веб-интерфейс). API POST /notes/text уже есть,
          при желании легко вернуть блок ниже.
      <Text style={styles.sectionTitle}>Текстовая заметка</Text>
      <View style={styles.textNoteBox}>
        <TextInput
          style={styles.textNoteInput}
          placeholder="Напишите мысль за день…"
          placeholderTextColor={colors.textMuted}
          value={textNote}
          onChangeText={setTextNote}
          multiline
        />
        <Pressable
          onPress={sendTextNote}
          disabled={isSendingText || !textNote.trim()}
          style={[styles.actionBtn, (isSendingText || !textNote.trim()) && styles.actionBtnDisabled]}
        >
          <Text style={styles.actionBtnText}>{isSendingText ? 'Отправка…' : 'Сохранить заметку'}</Text>
        </Pressable>
      </View>
      */}

      <Text style={styles.sectionTitle}>Очередь на отправку</Text>
      <FlatList
        data={pendingNotes}
        keyExtractor={(item) => String(item.id)}
        style={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>Нет неотправленных записей</Text>}
        renderItem={({ item }) => (
          <View style={styles.noteRow}>
            <Text style={styles.noteText}>
              {STATUS_ICON[item.status] ?? '❓'}  {formatRecordedAt(item.recorded_at)}
            </Text>
            <View style={styles.noteRight}>
              <Text style={[styles.noteStatus, { color: STATUS_COLOR[item.status] ?? colors.textMuted }]}>
                {item.status}
              </Text>
              {item.status === 'ERROR' && item.error ? (
                <Text style={styles.noteError} numberOfLines={1}>
                  {item.error}
                </Text>
              ) : null}
              <Pressable onPress={() => removeNote(item)} hitSlop={8}>
                <Text style={styles.removeBtn}>✕</Text>
              </Pressable>
            </View>
          </View>
        )}
      />

      <View style={styles.navRow}>
        <Pressable onPress={() => navigation.navigate('Calendar')} style={styles.navBtn}>
          <Text style={styles.navBtnText}>Календарь</Text>
        </Pressable>
        <Pressable onPress={() => navigation.navigate('Search')} style={styles.navBtn}>
          <Text style={styles.navBtnText}>Поиск</Text>
        </Pressable>
        <Pressable onPress={() => navigation.navigate('Settings')} style={styles.navBtn}>
          <Text style={styles.navBtnText}>Настройки</Text>
        </Pressable>
      </View>
    </View>
  );
}
