import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import LibraryScreen from './src/screens/LibraryScreen';
import ReaderScreen from './src/screens/ReaderScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { ThemeProvider, useThemeMode } from './src/theme/ThemeContext';
import { loadSettings } from './src/storage/settings';

const Stack = createNativeStackNavigator();

function NavStack() {
  const { isDark, colors } = useThemeMode();
  const base = isDark ? DarkTheme : DefaultTheme;

  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      primary: colors.accent,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="Library" component={LibraryScreen} options={{ title: 'Библиотека' }} />
        <Stack.Screen
          name="Reader"
          component={ReaderScreen}
          options={({ route }) => ({ title: route.params?.book?.title ?? 'Чтение' })}
        />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Настройки' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  const [initialSettings, setInitialSettings] = useState(null);

  useEffect(() => {
    loadSettings().then(setInitialSettings);
  }, []);

  if (!initialSettings) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider initialSettings={initialSettings}>
        <NavStack />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
