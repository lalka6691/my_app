import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { getDays, searchDays } from '../services/api';
import { colorMap, colors } from '../services/theme';
import type { DaySummary, SearchResult } from '../services/types';
import type { RootStackParamList } from '../services/navigation';
import { commonStyles as cs } from './common.styles';

type Props = NativeStackScreenProps<RootStackParamList, 'Search'>;

const styles = StyleSheet.create({
  searchInput: { marginBottom: 12 },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: 14, marginBottom: 10, borderLeftWidth: 4 },
  badge: { color: colors.textMuted, fontSize: 11, fontWeight: '700', marginBottom: 4 },
  hint: { color: colors.textMuted, fontSize: 12, marginBottom: 8 },
});

export default function SearchScreen({ navigation }: Props) {
  const [days, setDays] = useState<DaySummary[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [serverResults, setServerResults] = useState<SearchResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setDays(await getDays());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Серверный поиск (с задержкой 400 мс), фоллбэк — клиентский по дням
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setServerResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        setServerResults(await searchDays(q));
        setError(null);
      } catch {
        // Сервер недоступен — падаем на клиентский поиск по уже загруженным дням
        setServerResults(null);
      } finally {
        setSearching(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [query]);

  const dayByDate = useMemo(() => {
    const map: Record<string, DaySummary> = {};
    for (const d of days) map[d.date] = d;
    return map;
  }, [days]);

  const clientFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return days;
    return days.filter(
      (d) =>
        d.date.includes(q) ||
        (d.micro_summary ?? '').toLowerCase().includes(q) ||
        (d.keywords ?? []).some((k) => k.toLowerCase().includes(q)) ||
        (d.strangers ?? []).some((s) => s.who.toLowerCase().includes(q) || (s.context ?? '').toLowerCase().includes(q)) ||
        d.facts_to_check.some((f) => f.toLowerCase().includes(q)) ||
        d.dreams.some((dr) => dr.text.toLowerCase().includes(q)),
    );
  }, [days, query]);

  if (loading) {
    return (
      <View style={cs.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  // Если сервер вернул результаты — показываем их (включая совпадения в полных транскриптах)
  const usingServer = serverResults !== null;

  return (
    <View style={cs.screen}>
      <View style={cs.content}>
        <TextInput
          style={[cs.input, styles.searchInput]}
          placeholder="Поиск по дню, описанию, ключевым словам, полным транскриптам…"
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
        />
        {error ? <Text style={{ color: colors.danger, marginBottom: 8 }}>{error}</Text> : null}
        {searching ? <ActivityIndicator color={colors.accent} style={{ marginBottom: 8 }} /> : null}
        {usingServer ? (
          <Text style={styles.hint}>
            Серверный поиск: найдено {serverResults?.length} совпадений (включая полные транскрипты)
          </Text>
        ) : null}
      </View>

      {usingServer ? (
        <FlatList
          data={serverResults ?? []}
          keyExtractor={(item, idx) => `${item.source}-${item.date}-${item.note_id ?? ''}-${idx}`}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}
          ListEmptyComponent={<Text style={[cs.muted, { textAlign: 'center', marginTop: 20 }]}>Ничего не найдено</Text>}
          renderItem={({ item }) => {
            const day = dayByDate[item.date];
            const isNote = item.source === 'note';
            return (
              <Pressable
                style={[styles.card, { borderLeftColor: colorMap[day?.day_color ?? ''] ?? colors.accent }]}
                onPress={() => navigation.navigate('DayCard', { date: item.date })}
              >
                <Text style={styles.badge}>
                  {item.date}
                  {isNote ? ` · ${item.recorded_at ?? ''} · ${item.note_source === 'text' ? '⌨️ текст' : '🎤 аудио'}` : ' · день'}
                </Text>
                <Text style={cs.text}>{item.snippet}</Text>
              </Pressable>
            );
          }}
        />
      ) : (
        <FlatList
          data={clientFiltered}
          keyExtractor={(item) => item.date}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}
          ListEmptyComponent={<Text style={[cs.muted, { textAlign: 'center', marginTop: 20 }]}>Ничего не найдено</Text>}
          renderItem={({ item }) => (
            <Pressable
              style={[styles.card, { borderLeftColor: colorMap[item.day_color] ?? colors.accent }]}
              onPress={() => navigation.navigate('DayCard', { date: item.date })}
            >
              <Text style={cs.cardTitle}>{item.date}</Text>
              <Text style={cs.text}>{item.micro_summary ?? 'Без описания'}</Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

