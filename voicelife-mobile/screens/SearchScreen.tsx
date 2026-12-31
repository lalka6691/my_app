import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { getDays } from '../services/api';
import { colorMap, colors } from '../services/theme';
import type { DaySummary } from '../services/types';
import type { RootStackParamList } from '../services/navigation';
import { commonStyles as cs } from './common.styles';

type Props = NativeStackScreenProps<RootStackParamList, 'Search'>;

const styles = StyleSheet.create({
  searchInput: { marginBottom: 12 },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: 14, marginBottom: 10, borderLeftWidth: 4 },
});

export default function SearchScreen({ navigation }: Props) {
  const [days, setDays] = useState<DaySummary[]>([]);
  const [query, setQuery] = useState('');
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

  const filtered = useMemo(() => {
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

  return (
    <View style={cs.screen}>
      <View style={cs.content}>
        <TextInput
          style={[cs.input, styles.searchInput]}
          placeholder="Поиск по дню, описанию, фактам, снам…"
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
        />
        {error ? <Text style={{ color: colors.danger, marginBottom: 8 }}>{error}</Text> : null}
      </View>
      <FlatList
        data={filtered}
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
    </View>
  );
}
