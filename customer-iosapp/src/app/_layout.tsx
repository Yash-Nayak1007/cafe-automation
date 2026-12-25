import React, { useEffect } from 'react';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CartProvider } from '@/context/CartContext';
import { NotificationProvider } from '@/context/NotificationContext';
import { useColorScheme } from '@/hooks/useColorScheme';
import { useTheme } from '@/hooks/useTheme';

void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const theme = useTheme();
  const colorScheme = useColorScheme();

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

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
      <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="cafe/[cafeId]/index" />
        <Stack.Screen name="cafe/[cafeId]/checkout" />
        <Stack.Screen name="cafe/[cafeId]/order/[orderId]/index" />
        <Stack.Screen name="cafe/[cafeId]/order/[orderId]/bill" />
        <Stack.Screen name="foodcourt/[foodCourtId]/index" />
        <Stack.Screen name="foodcourt/[foodCourtId]/checkout" />
        <Stack.Screen name="foodcourt/[foodCourtId]/display" />
        <Stack.Screen name="foodcourt/[foodCourtId]/order/[fcOrderId]/index" />
        <Stack.Screen name="foodcourt/[foodCourtId]/order/[fcOrderId]/bill" />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <CartProvider>
        <NotificationProvider>
          <RootNavigator />
        </NotificationProvider>
      </CartProvider>
    </SafeAreaProvider>
  );
}
