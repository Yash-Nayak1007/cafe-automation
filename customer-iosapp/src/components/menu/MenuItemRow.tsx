import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { formatCurrency } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { MenuItem } from '@/types/api';

interface MenuItemRowProps {
  item: MenuItem;
  currency?: string;
  cartQuantity?: number;
  disabledReason?: string | null;
  onSelect: (item: MenuItem) => void;
  onQuickAdd?: (item: MenuItem) => void;
}

export function MenuItemRow({
  item,
  currency = 'INR',
  cartQuantity = 0,
  disabledReason = null,
  onSelect,
  onQuickAdd,
}: MenuItemRowProps) {
  const theme = useTheme();

  const hasVariants = (item.variants?.length ?? 0) > 0;
  const hasAddons = (item.addon_groups?.length ?? 0) > 0;
  const canQuickAdd = !hasVariants && !hasAddons && Boolean(onQuickAdd);
  const isOrderable = item.is_orderable !== false && item.is_available && !disabledReason;

  const displayPrice = hasVariants && item.variants
    ? Math.min(...item.variants.map((v) => v.price))
    : item.base_price;

  return (
    <Pressable
      onPress={() => onSelect(item)}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: cartQuantity > 0 ? theme.primary : theme.border,
          opacity: isOrderable ? (pressed ? 0.92 : 1) : 0.65,
        },
      ]}>
      <View style={styles.content}>
        <View style={styles.topMeta}>
          <View
            style={[
              styles.vegBox,
              { borderColor: item.is_veg ? '#15803D' : '#B91C1C' },
            ]}>
            <View
              style={[
                styles.vegDot,
                { backgroundColor: item.is_veg ? '#15803D' : '#B91C1C' },
              ]}
            />
          </View>
          {cartQuantity > 0 ? (
            <Badge label={`${cartQuantity} in cart`} tone="accent" />
          ) : null}
          {!item.is_available ? (
            <Badge label="Sold Out" tone="danger" />
          ) : item.within_schedule === false ? (
            <Badge label={item.schedule_status || 'Scheduled'} tone="warning" />
          ) : null}
        </View>

        <Text style={[styles.title, { color: theme.text }]}>{item.name}</Text>

        {item.description ? (
          <Text
            style={[styles.desc, { color: theme.textSecondary }]}
            numberOfLines={2}>
            {item.description}
          </Text>
        ) : null}

        <View style={styles.priceRow}>
          <Text style={[styles.price, { color: theme.text }]}>
            {hasVariants ? 'From ' : ''}
            {formatCurrency(displayPrice, currency)}
          </Text>
          {item.prep_time_min ? (
            <View style={styles.prepWrap}>
              <Ionicons name="time-outline" size={13} color={theme.textMuted} />
              <Text style={[styles.prepText, { color: theme.textMuted }]}>
                {item.prep_time_min}m
              </Text>
            </View>
          ) : null}
          {hasVariants || hasAddons ? (
            <Text style={[styles.customText, { color: theme.textMuted }]}>
              Customizable
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.rightCol}>
        {item.image_url ? (
          <Image
            source={{ uri: item.image_url }}
            style={[styles.image, { backgroundColor: theme.surfaceElevated }]}
            contentFit="cover"
          />
        ) : null}

        <Button
          title={canQuickAdd ? 'Add' : 'Select'}
          size="sm"
          variant={cartQuantity > 0 ? 'primary' : 'outline'}
          disabled={!isOrderable}
          onPress={() => {
            if (canQuickAdd && onQuickAdd) {
              onQuickAdd(item);
            } else {
              onSelect(item);
            }
          }}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    gap: Spacing.md,
    alignItems: 'center',
  },
  content: {
    flex: 1,
    gap: 5,
  },
  topMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  vegBox: {
    width: 15,
    height: 15,
    borderRadius: 3,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vegDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  desc: {
    fontSize: 13,
    lineHeight: 18,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: 2,
  },
  price: {
    fontSize: 15,
    fontWeight: '800',
  },
  prepWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  prepText: {
    fontSize: 12,
    fontWeight: '600',
  },
  customText: {
    fontSize: 11,
    fontWeight: '600',
  },
  rightCol: {
    alignItems: 'center',
    gap: Spacing.sm,
    minWidth: 84,
  },
  image: {
    width: 78,
    height: 68,
    borderRadius: Radius.md,
  },
});
