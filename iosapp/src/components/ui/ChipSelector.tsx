import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, type ViewStyle } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

interface ChipSelectorProps<T extends string> {
  options: readonly ChipOption<T>[];
  value: T;
  onChange: (next: T) => void;
  scrollable?: boolean;
  style?: ViewStyle;
}

export function ChipSelector<T extends string>({
  options,
  value,
  onChange,
  scrollable = true,
  style,
}: ChipSelectorProps<T>) {
  const theme = useTheme();

  const chips = options.map((opt) => {
    const active = opt.value === value;
    return (
      <Pressable
        key={opt.value || '__all'}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPress={() => onChange(opt.value)}
        style={({ pressed }) => [
          styles.chip,
          {
            backgroundColor: active
              ? theme.primary
              : pressed
                ? theme.surfacePressed
                : theme.surfaceElevated,
            borderColor: active ? theme.primary : theme.border,
          },
        ]}>
        <Text
          style={[
            styles.chipText,
            { color: active ? theme.onPrimary : theme.textSecondary },
          ]}>
          {opt.label}
        </Text>
      </Pressable>
    );
  });

  if (!scrollable) {
    return <ScrollView style={style} contentContainerStyle={styles.wrapRow}>{chips}</ScrollView>;
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={style}
      contentContainerStyle={styles.row}>
      {chips}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 2,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  chip: {
    minHeight: 38,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
