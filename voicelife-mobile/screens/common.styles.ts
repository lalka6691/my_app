// Общие стили экранов.
import { StyleSheet } from 'react-native';
import { colors } from '../services/theme';

export const commonStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  headerTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: 14, marginBottom: 10 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  text: { color: colors.text, fontSize: 15 },
  muted: { color: colors.textMuted, fontSize: 13 },
  sectionLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '700', marginTop: 10, marginBottom: 4, textTransform: 'uppercase' },
  btn: { backgroundColor: colors.cardAlt, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center' },
  btnAccent: { backgroundColor: colors.accent },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  btnOutline: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  btnOutlineText: { color: colors.text, fontWeight: '600', fontSize: 14 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
