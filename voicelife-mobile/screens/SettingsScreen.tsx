import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { checkHealth } from '../services/api';
import { DEFAULT_API_BASE, getApiBase, loadApiBase, setApiBase } from '../services/config';
import { colors } from '../services/theme';
import type { RootStackParamList } from '../services/navigation';
import { commonStyles as cs } from './common.styles';

type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;

const styles = StyleSheet.create({
  hint: { color: colors.textMuted, fontSize: 13, marginTop: 8, lineHeight: 18 },
  row: { flexDirection: 'row', gap: 10, marginTop: 12 },
  result: { marginTop: 12, fontSize: 15, fontWeight: '700' },
});

export default function SettingsScreen({ navigation }: Props) {
  const [value, setValue] = useState(DEFAULT_API_BASE);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    loadApiBase().then((base) => setValue(base));
  }, []);

  async function save() {
    setSaving(true);
    setStatus(null);
    try {
      const saved = await setApiBase(value);
      setValue(saved);
      const ok = await checkHealth();
      setStatus({ ok, text: ok ? `Сервер доступен: ${saved}` : `Сохранено (${saved}), но сервер не отвечает` });
    } catch (e) {
      Alert.alert('Ошибка', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={cs.screen} contentContainerStyle={cs.content}>
      <Text style={cs.headerTitle}>Настройки</Text>

      <View style={[cs.card, { marginTop: 12 }]}>
        <Text style={cs.sectionLabel}>Адрес сервера VoiceLife</Text>
        <TextInput
          style={cs.input}
          value={value}
          onChangeText={setValue}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder={DEFAULT_API_BASE}
          placeholderTextColor={colors.textMuted}
        />
        <Text style={styles.hint}>
          Укажите IP компьютера с запущенным сервером и порт 8000, например {DEFAULT_API_BASE}.{'\n'}
          Телефон и ПК должны быть в одной Wi-Fi сети. Текущий адрес: {getApiBase()}
        </Text>
        <View style={styles.row}>
          <Pressable style={[cs.btn, cs.btnAccent, { flex: 1 }]} onPress={save} disabled={saving}>
            <Text style={cs.btnText}>{saving ? 'Проверка…' : 'Сохранить и проверить'}</Text>
          </Pressable>
          <Pressable style={[cs.btnOutline, { flex: 1 }]} onPress={() => setValue(DEFAULT_API_BASE)}>
            <Text style={cs.btnOutlineText}>По умолчанию</Text>
          </Pressable>
        </View>
        {status ? (
          <Text style={[styles.result, { color: status.ok ? colors.success : colors.warning }]}>{status.text}</Text>
        ) : null}
      </View>

      <Pressable style={cs.btnOutline} onPress={() => navigation.goBack()}>
        <Text style={cs.btnOutlineText}>Назад</Text>
      </Pressable>
    </ScrollView>
  );
}
