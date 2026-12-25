import React, { useEffect } from 'react';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
  useSegments,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { getHomeHrefForPortal } from '@/constants/roles';
import { AuthProvider } from '@/context/AuthContext';
import { NotificationProvider } from '@/context/NotificationContext';
import { useAuth } from '@/hooks/useAuth';
import { useColorScheme } from '@/hooks/useColorScheme';
import { useTheme } from '@/hooks/useTheme';

void SplashScreen.preventAutoHideAsync();

function AuthNavigationGate() {
  const { status, portal } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const theme = useTheme();
  const colorScheme = useColorScheme();

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  useEffect(() => {
    const firstSegment = segments[0];

    if (status === 'bootstrapping' || status === 'connection_error') {
      if (firstSegment !== undefined) {
        router.replace('/');
      }
      return;
    }

    if (status === 'unauthenticated') {
      if (firstSegment !== '(auth)') {
        router.replace('/(auth)/login');
      }
      return;
    }

    if (status === 'authenticated' && portal) {
      const expectedGroup = `(${portal})`;
      const isAllowedShared = firstSegment === 'change-password';
      if (firstSegment !== expectedGroup && !isAllowedShared) {
        router.replace(getHomeHrefForPortal(portal));
      }
    }
  }, [portal, router, segments, status]);

  const navTheme = colorScheme === 'dark' ? DarkTheme : DefaultTheme;

  return (
    <ThemeProvider
      value={{
        ...navTheme,
        colors: {
          ...navTheme.colors,
          background: theme.background,
          card: theme.surface,
          text: theme.text,
          border: theme.border,
          primary: theme.primary,
        },
      }}>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(kitchen)" />
        <Stack.Screen name="(stall)" />
        <Stack.Screen name="(manager)" />
        <Stack.Screen name="(owner)" />
        <Stack.Screen
          name="change-password"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NotificationProvider>
          <AuthNavigationGate />
        </NotificationProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
