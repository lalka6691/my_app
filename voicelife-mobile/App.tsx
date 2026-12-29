import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { loadApiBase } from './services/config';
import { colors } from './services/theme';
import type { RootStackParamList } from './services/navigation';
import RecordScreen from './screens/RecordScreen';
import CalendarScreen from './screens/CalendarScreen';
import DayCardScreen from './screens/DayCardScreen';
import SearchScreen from './screens/SearchScreen';
import WeeklySummaryScreen from './screens/WeeklySummaryScreen';
import SettingsScreen from './screens/SettingsScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

const navTheme = {
  ...DefaultTheme,
  dark: true,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.accent,
    background: colors.bg,
    card: colors.card,
    text: colors.text,
    border: colors.border,
    notification: colors.accent,
  },
};

export default function App() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    loadApiBase().finally(() => setReady(true));
  }, []);

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <NavigationContainer theme={navTheme}>
      <StatusBar style="light" />
      <Stack.Navigator
        initialRouteName="Record"
        screenOptions={{
          headerStyle: { backgroundColor: colors.card },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="Record" component={RecordScreen} options={{ title: 'VoiceLife — запись' }} />
        <Stack.Screen name="Calendar" component={CalendarScreen} options={{ title: 'Календарь' }} />
        <Stack.Screen name="DayCard" component={DayCardScreen} options={{ title: 'День' }} />
        <Stack.Screen name="Search" component={SearchScreen} options={{ title: 'Поиск' }} />
        <Stack.Screen name="Weekly" component={WeeklySummaryScreen} options={{ title: 'Неделя' }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Настройки' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
