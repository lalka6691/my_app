import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { getDays } from '../services/api';
import { shiftDate, todayIso } from '../services/format';
import { colorMap, colors } from '../services/theme';
import type { DaySummary } from '../services/types';
import type { RootStackParamList } from '../services/navigation';
import { commonStyles as cs } from './common.styles';

type Props = NativeStackScreenProps<RootStackParamList, 'Weekly'>;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  dayItem: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  dayDot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  dayText: { color: colors.text, fontSize: 15 },
  count: { color: colors.textMuted, fontSize: 13 },
});

export default function WeeklySummaryScreen({ navigation }: Props) {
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

  const week = useMemo(() => {
    const end = todayIso();
    const result: { date: string; day: DaySummary | undefined }[] = [];
    for (let i = 6; i >= 0; i--) {
      const date = shiftDate(end, -i);
      result.push({ date, day: days.find((d) => d.date === date) });
    }
    return result;
  }, [days]);

  const colorsCount = useMemo(() => {
    const cnt: Record<string, number> = {};
    for (const w of week) {
      if (w.day) cnt[w.day.day_color] = (cnt[w.day.day_color] ?? 0) + 1;
    }
    return cnt;
  }, [week]);

  if (loading) {
    return (
      <View style={cs.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <ScrollView style={cs.screen} contentContainerStyle={cs.content}>
      <Text style={cs.headerTitle}>Неделя</Text>
      {error ? <Text style={{ color: colors.danger, marginTop: 8 }}>{error}</Text> : null}

      <View style={cs.card}>
        {week.map((w) => (
          <Pressable
            key={w.date}
            style={styles.dayItem}
            onPress={() => w.day && navigation.navigate('DayCard', { date: w.date })}
          >
            <View style={[styles.dayDot, { backgroundColor: w.day ? colorMap[w.day.day_color] ?? colors.accent : colors.border }]} />
            <Text style={styles.dayText}>{w.date}</Text>
            <Text style={[styles.count, { marginLeft: 'auto' }]}>
              {w.day ? (w.day.micro_summary ?? '—') : 'нет записи'}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={cs.card}>
        <Text style={cs.sectionLabel}>Итоги по цветам</Text>
        {Object.keys(colorsCount).length === 0 ? (
          <Text style={cs.muted}>За эту неделю записей нет</Text>
        ) : (
          Object.entries(colorsCount).map(([c, n]) => (
            <View key={c} style={styles.row}>
              <Text style={cs.text}>{c}</Text>
              <Text style={cs.text}>{n}</Text>
            </View>
          ))
        )}
      </View>

      <Pressable style={cs.btnOutline} onPress={() => navigation.goBack()}>
        <Text style={cs.btnOutlineText}>Назад</Text>
      </Pressable>
    </ScrollView>
  );
}
