import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

interface ColdStartBannerProps {
  visible: boolean;
  message?: string;
}

export function ColdStartBanner({
  visible,
  message = 'Waking up BiteByte cloud server… this first request may take a moment.',
}: ColdStartBannerProps) {
  const theme = useTheme();
  if (!visible) return null;

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: theme.warningSoft,
          borderColor: theme.borderStrong,
        },
      ]}>
      <ActivityIndicator size="small" color={theme.warning} />
      <Text style={[styles.text, { color: theme.warning }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  text: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
});
