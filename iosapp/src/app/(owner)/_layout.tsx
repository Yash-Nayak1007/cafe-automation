import React from 'react';
import { Redirect, Stack } from 'expo-router';

import { useAuth } from '@/hooks/useAuth';

export default function OwnerLayout() {
  const { status, portal } = useAuth();
  if (status !== 'authenticated' || portal !== 'owner') {
    return <Redirect href="/" />;
  }
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
    </Stack>
  );
}
