import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { formatCurrency } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useCart } from '@/hooks/useCart';
import { useTheme } from '@/hooks/useTheme';

interface CartFloatingBarProps {
  onPress: () => void;
}

export function CartFloatingBar({ onPress }: CartFloatingBarProps) {
  const theme = useTheme();
  const { scope, itemCount, estimatedSubtotal } = useCart();

  if (!scope || itemCount === 0) return null;

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [
          styles.bar,
          {
            backgroundColor: theme.primary,
            opacity: pressed ? 0.9 : 1,
          },
        ]}>
        <View style={styles.left}>
          <View style={styles.countPill}>
            <Text style={[styles.countText, { color: theme.primary }]}>
              {itemCount}
            </Text>
          </View>
          <View style={styles.meta}>
            <Text style={styles.scopeName} numberOfLines={1}>
              {scope.name}
            </Text>
            <Text style={styles.subText}>
              Est. {formatCurrency(estimatedSubtotal, scope.currency)} + tax
            </Text>
          </View>
        </View>

        <View style={styles.right}>
          <Text style={styles.cta}>Checkout</Text>
          <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
    paddingTop: Spacing.xs,
  },
  bar: {
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
  },
  countPill: {
    minWidth: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  countText: {
    fontSize: 13,
    fontWeight: '800',
  },
  meta: {
    flex: 1,
  },
  scopeName: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  subText: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 12,
    fontWeight: '600',
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cta: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
