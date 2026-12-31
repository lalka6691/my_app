import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { getDays } from '../services/api';
import { todayIso } from '../services/format';
import { colorMap, colors } from '../services/theme';
import type { DaySummary } from '../services/types';
import type { RootStackParamList } from '../services/navigation';
import { commonStyles as cs } from './common.styles';

type Props = NativeStackScreenProps<RootStackParamList, 'Calendar'>;

interface MonthCell {
  key: string;
  date: string | null;
  day: number | null;
}

/** Сетка месяца: 7 колонок (Пн..Вс), пустые ячейки до/после. */
function buildMonth(year: number, month: number): MonthCell[] {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // JS: 0=Вс → сдвиг к Пн
  const cells: MonthCell[] = [];
  for (let i = 0; i < lead; i++) cells.push({ key: `lead-${i}`, date: null, day: null });
  const pad = (n: number) => String(n).padStart(2, '0');
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ key: `${year}-${pad(month + 1)}-${pad(d)}`, date: `${year}-${pad(month + 1)}-${pad(d)}`, day: d });
  }
  while (cells.length % 7 !== 0) cells.push({ key: `tail-${cells.length}`, date: null, day: null });
  return cells;
}

const styles = StyleSheet.create({
  arrow: { paddingHorizontal: 14, paddingVertical: 6 },
  arrowText: { color: colors.accent, fontSize: 26, fontWeight: '700' },
  weekdays: { flexDirection: 'row', marginBottom: 6 },
  weekday: { flex: 1, textAlign: 'center', color: colors.textMuted, fontSize: 11, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    backgroundColor: colors.card,
  },
  cellEmpty: { width: `${100 / 7}%`, aspectRatio: 1 },
  cellToday: { backgroundColor: colors.cardAlt },
  cellDay: { color: colors.text, fontSize: 14, fontWeight: '600' },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 3 },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: '#0f172a', fontSize: 11, fontWeight: '700' },
  footer: { flexDirection: 'row', gap: 10, padding: 12 },
});

export default function CalendarScreen({ navigation }: Props) {
  const today = useMemo(() => todayIso(), []);
  const [cursor, setCursor] = useState(() => {
    const [y, m] = today.split('-').map(Number);
    return { year: y, month: m - 1 };
  });
  const [days, setDays] = useState<DaySummary[]>([]);
  const [loading, setLoading] = useState(true);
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

  const byDate = useMemo(() => {
    const map: Record<string, DaySummary> = {};
    for (const d of days) map[d.date] = d;
    return map;
  }, [days]);

  const cells = useMemo(() => buildMonth(cursor.year, cursor.month), [cursor]);

  function shiftMonth(delta: number) {
    setCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleDateString('ru-RU', {
    month: 'long',
    year: 'numeric',
  });
  const monthPrefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`;
  const daysInMonth = days.filter((d) => d.date.startsWith(monthPrefix));

  if (loading) {
    return (
      <View style={cs.center}>
        <ActivityIndicator color={colors.accent} />
        <Text style={[cs.muted, { marginTop: 10 }]}>Загрузка…</Text>
      </View>
    );
  }

  return (
    <View style={cs.screen}>
      <FlatList
        contentContainerStyle={cs.content}
        data={daysInMonth}
        keyExtractor={(item) => item.date}
        refreshControl={<RefreshControl refreshing={false} onRefresh={load} tintColor={colors.accent} />}
        ListHeaderComponent={
          <View>
            <View style={cs.headerRow}>
              <Pressable onPress={() => shiftMonth(-1)} style={styles.arrow}>
                <Text style={styles.arrowText}>‹</Text>
              </Pressable>
              <Text style={cs.headerTitle}>{monthLabel}</Text>
              <Pressable onPress={() => shiftMonth(1)} style={styles.arrow}>
                <Text style={styles.arrowText}>›</Text>
              </Pressable>
            </View>
            {error ? <Text style={{ color: colors.danger, marginBottom: 8 }}>{error}</Text> : null}
            <View style={styles.weekdays}>
              {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((w) => (
                <Text key={w} style={styles.weekday}>{w}</Text>
              ))}
            </View>
            <View style={styles.grid}>
              {cells.map((cell) => {
                if (!cell.date) return <View key={cell.key} style={styles.cellEmpty} />;
                const day = byDate[cell.date];
                const isToday = cell.date === today;
                return (
                  <Pressable
                    key={cell.key}
                    style={[
                      styles.cell,
                      isToday && styles.cellToday,
                      day ? { borderColor: colorMap[day.day_color] ?? colors.border } : null,
                    ]}
                    onPress={() => day && navigation.navigate('DayCard', { date: cell.date as string })}
                  >
                    <Text style={[styles.cellDay, day ? { color: colorMap[day.day_color] ?? colors.text } : null]}>
                      {cell.day}
                    </Text>
                    {day ? <View style={[styles.dot, { backgroundColor: colorMap[day.day_color] ?? colors.accent }]} /> : null}
                  </Pressable>
                );
              })}
            </View>
            <Text style={[cs.sectionLabel, { marginTop: 18 }]}>Дни с записями</Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable style={cs.card} onPress={() => navigation.navigate('DayCard', { date: item.date })}>
            <View style={cs.headerRow}>
              <Text style={cs.cardTitle}>{item.date}</Text>
              <View style={[styles.badge, { backgroundColor: colorMap[item.day_color] ?? colors.accent }]}>
                <Text style={styles.badgeText}>{item.day_color}</Text>
              </View>
            </View>
            <Text style={cs.text}>{item.micro_summary ?? 'Без описания'}</Text>
            {item.needs_review ? (
              <Text style={{ color: colors.warning, marginTop: 6 }}>
                ⚠ Требует проверки
                {item.review_reasons && item.review_reasons.length > 0 ? ' (' + item.review_reasons.join(', ') + ')' : ''}
              </Text>
            ) : null}
          </Pressable>
        )}
        ListEmptyComponent={
          <Text style={[cs.muted, { textAlign: 'center', marginTop: 20 }]}>
            {error ? 'Сервер недоступен' : 'Записей в этом месяце нет'}
          </Text>
        }
      />
      <View style={styles.footer}>
        <Pressable style={[cs.btnOutline, { flex: 1 }]} onPress={() => navigation.navigate('Search')}>
          <Text style={cs.btnOutlineText}>Поиск</Text>
        </Pressable>
        <Pressable style={[cs.btnOutline, { flex: 1 }]} onPress={() => navigation.navigate('Weekly')}>
          <Text style={cs.btnOutlineText}>Неделя</Text>
        </Pressable>
        <Pressable style={[cs.btnOutline, { flex: 1 }]} onPress={() => navigation.goBack()}>
          <Text style={cs.btnOutlineText}>Назад</Text>
        </Pressable>
      </View>
    </View>
  );
}
