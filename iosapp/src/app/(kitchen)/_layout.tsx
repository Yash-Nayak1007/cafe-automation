import React from 'react';
import { Redirect, Stack } from 'expo-router';

import { useAuth } from '@/hooks/useAuth';

export default function KitchenLayout() {
  const { status, portal } = useAuth();
  if (status !== 'authenticated' || portal !== 'kitchen') {
    return <Redirect href="/" />;
  }
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
    </Stack>
  );
}
