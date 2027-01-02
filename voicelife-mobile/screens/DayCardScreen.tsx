import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { absoluteUrl } from '../services/config';
import { addTextNote, getDay, getDayAudio, getNotes, processDay } from '../services/api';
import { colorMap, colors } from '../services/theme';
import type { DayAudio, DayDetail, NoteItem } from '../services/types';
import type { RootStackParamList } from '../services/navigation';
import { commonStyles as cs } from './common.styles';

type Props = NativeStackScreenProps<RootStackParamList, 'DayCard'>;

const styles = StyleSheet.create({
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: '#0f172a', fontSize: 11, fontWeight: '700' },
  summary: { marginBottom: 6 },
  noteBox: { marginBottom: 8 },
  audioRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  playBtn: { fontWeight: '700', fontSize: 14, paddingLeft: 10 },
  noteInput: {
    backgroundColor: colors.cardAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    minHeight: 60,
    marginBottom: 8,
  },
  actionsRow: { flexDirection: 'row', gap: 8 },
  actionBtn: { flex: 1, backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  actionBtnAlt: { backgroundColor: colors.cardAlt },
  actionBtnDisabled: { opacity: 0.5 },
  actionBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={cs.card}>
      <Text style={cs.sectionLabel}>{label}</Text>
      {children}
    </View>
  );
}

function AudioPlayer({ url, name }: { url: string; name: string }) {
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  return (
    <View style={styles.audioRow}>
      <Text style={[cs.text, { flexShrink: 1 }]} numberOfLines={1}>
        🎧 {name}
      </Text>
      <Text
        style={[styles.playBtn, { color: colors.accent }]}
        onPress={() => {
          if (status.playing) {
            player.pause();
          } else {
            player.play();
          }
        }}
      >
        {status.playing ? '⏸ Пауза' : '▶ Слушать'}
      </Text>
    </View>
  );
}

export default function DayCardScreen({ route }: Props) {
  const { date } = route.params;
  const [day, setDay] = useState<DayDetail | null>(null);
  const [audio, setAudio] = useState<DayAudio[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newNote, setNewNote] = useState('');

  async function doReprocess() {
    setBusy(true);
    try {
      const res = await processDay(date);
      Alert.alert('Готово', res.message ?? 'День перестроен');
      await load();
    } catch (e) {
      Alert.alert('Ошибка перестройки', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function addNoteAndReprocess() {
    const text = newNote.trim();
    if (!text) return;
    setBusy(true);
    try {
      await addTextNote(text, `${date} 12:00`);
      setNewNote('');
      await doReprocess();
    } catch (e) {
      Alert.alert('Ошибка', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [d, a, n] = await Promise.all([getDay(date), getDayAudio(date), getNotes(date)]);
      setDay(d);
      setAudio(a);
      setNotes(n);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <View style={cs.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (error || !day) {
    return (
      <View style={cs.center}>
        <Text style={{ color: colors.danger }}>{error ?? 'День не найден'}</Text>
      </View>
    );
  }

  const color = colorMap[day.day_color] ?? colors.accent;
  const wakeText = day.wake_up
    ? [
        day.wake_up.time ? `время: ${day.wake_up.time}` : null,
        day.wake_up.sleep_quality ? `сон: ${day.wake_up.sleep_quality}` : null,
        day.wake_up.notes ? day.wake_up.notes : null,
      ]
        .filter(Boolean)
        .join(' · ') || '—'
    : null;

  return (
    <ScrollView style={cs.screen} contentContainerStyle={cs.content}>
      <View style={cs.headerRow}>
        <Text style={cs.headerTitle}>{day.date}</Text>
        <View style={[styles.badge, { backgroundColor: color }]}>
          <Text style={styles.badgeText}>{day.day_color}</Text>
        </View>
      </View>

      {day.micro_summary ? <Text style={[cs.text, styles.summary]}>{day.micro_summary}</Text> : null}
      {day.needs_review ? (
        <Text style={{ color: colors.warning }}>
          ⚠ Требует проверки
          {day.review_reasons && day.review_reasons.length > 0
            ? ' — ' +
              day.review_reasons
                .map((r) =>
                  r === 'whisper_low_confidence'
                    ? 'Whisper не уверен в тексте'
                    : r === 'llm_unsure'
                      ? 'нейронка не уверена в фактах'
                      : r,
                )
                .join(', ')
            : ''}
        </Text>
      ) : null}

      {day.mood != null || day.energy != null ? (
        <Block label="Настроение и энергия">
          <Text style={cs.text}>
            {day.mood != null ? `настроение: ${'★'.repeat(Math.max(0, Math.min(5, day.mood)))}${'☆'.repeat(5 - Math.max(0, Math.min(5, day.mood)))} (${day.mood}/5)` : ''}
            {day.mood != null && day.energy != null ? '   ·   ' : ''}
            {day.energy != null ? `энергия: ${day.energy}/5` : ''}
          </Text>
        </Block>
      ) : null}

      <Block label="Пробуждение">
        {wakeText ? <Text style={cs.text}>{wakeText}</Text> : <Text style={cs.muted}>—</Text>}
      </Block>
      <Block label="Утро">{day.morning ? <Text style={cs.text}>{day.morning}</Text> : <Text style={cs.muted}>—</Text>}</Block>
      <Block label="День">{day.afternoon ? <Text style={cs.text}>{day.afternoon}</Text> : <Text style={cs.muted}>—</Text>}</Block>
      <Block label="Вечер">{day.evening ? <Text style={cs.text}>{day.evening}</Text> : <Text style={cs.muted}>—</Text>}</Block>

      {day.location ? (
        <Block label="Локация">
          <Text style={cs.text}>{day.location}</Text>
        </Block>
      ) : null}

      {day.hygiene.length > 0 ? (
        <Block label="Гигиена">
          <Text style={cs.text}>{day.hygiene.join(', ')}</Text>
        </Block>
      ) : null}

      {day.strangers && day.strangers.length > 0 ? (
        <Block label="Посторонние люди">
          {day.strangers.map((s, i) => (
            <Text key={i} style={cs.text}>
              • {s.who}
              {s.context ? ` — ${s.context}` : ''}
            </Text>
          ))}
        </Block>
      ) : null}

      {day.keywords && day.keywords.length > 0 ? (
        <Block label="Ключевые слова">
          <Text style={cs.muted}>{day.keywords.join(' · ')}</Text>
        </Block>
      ) : null}

      {day.games.length > 0 ? (
        <Block label="Игры">
          {day.games.map((g, i) => (
            <Text key={i} style={cs.text}>
              • {g.title}
              {g.status ? ` (${g.status})` : ''}
              {g.impression ? ` — ${g.impression}` : ''}
            </Text>
          ))}
        </Block>
      ) : null}

      {day.expenses.length > 0 ? (
        <Block label="Траты">
          {day.expenses.map((e, i) => (
            <Text key={i} style={cs.text}>
              • {e.item}
              {e.cost != null ? ` — ${e.cost}` : ''}
              {e.note ? ` (${e.note})` : ''}
            </Text>
          ))}
        </Block>
      ) : null}

      {day.health.length > 0 ? (
        <Block label="Здоровье">
          {day.health.map((h, i) => (
            <Text key={i} style={cs.text}>
              • {h.topic}
              {h.details ? `: ${h.details}` : ''}
            </Text>
          ))}
        </Block>
      ) : null}

      {day.dreams.length > 0 ? (
        <Block label="Сны">
          {day.dreams.map((d, i) => (
            <Text key={i} style={cs.text}>
              • {d.text}
              {d.lucid ? ' 🌙 осознанный' : ''}
              {d.emotions ? ` [${d.emotions}]` : ''}
            </Text>
          ))}
        </Block>
      ) : null}

      {day.misc ? (
        <Block label="Прочее">
          <Text style={cs.text}>{day.misc}</Text>
        </Block>
      ) : null}

      {day.facts_to_check.length > 0 ? (
        <Block label="Факты для проверки">
          <Text style={cs.text}>{day.facts_to_check.join('; ')}</Text>
        </Block>
      ) : null}

      {audio.length > 0 ? (
        <Block label="Аудио">
          {audio.map((a) => (
            <AudioPlayer key={a.file_hash} url={absoluteUrl(a.url)} name={a.filename} />
          ))}
        </Block>
      ) : null}

      {notes.length > 0 ? (
        <Block label="Заметки дня">
          {notes.map((n) => (
            <View key={n.id} style={styles.noteBox}>
              <Text style={cs.muted}>
                {n.source === 'text' ? '⌨️ текст' : '🎤 аудио'}
                {n.low_confidence ? ' · ⚠ низкая уверенность' : ''}
                {n.user_corrected ? ' · исправлено' : ''}
              </Text>
              <Text style={cs.text}>{n.transcript || '—'}</Text>
            </View>
          ))}
        </Block>
      ) : null}

      <Block label="Дописать день">
        <TextInput
          style={styles.noteInput}
          placeholder="Добавить заметку к этому дню…"
          placeholderTextColor={colors.textMuted}
          value={newNote}
          onChangeText={setNewNote}
          multiline
          editable={!busy}
        />
        <View style={styles.actionsRow}>
          <Pressable
            style={[styles.actionBtn, (busy || !newNote.trim()) && styles.actionBtnDisabled]}
            onPress={addNoteAndReprocess}
            disabled={busy || !newNote.trim()}
          >
            <Text style={styles.actionBtnText}>{busy ? '…' : '+ Заметка и перестроить'}</Text>
          </Pressable>
          <Pressable style={[styles.actionBtn, styles.actionBtnAlt, busy && styles.actionBtnDisabled]} onPress={doReprocess} disabled={busy}>
            <Text style={styles.actionBtnText}>{busy ? '…' : '🔄 Перестроить день'}</Text>
          </Pressable>
        </View>
      </Block>
    </ScrollView>
  );
}
