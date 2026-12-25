import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SheetModal } from '@/components/ui/SheetModal';
import { TextField } from '@/components/ui/TextField';
import { formatCurrency } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import type { CartAddonSnapshot, CartItem } from '@/context/CartContext';
import { useTheme } from '@/hooks/useTheme';
import type { Addon, MenuItem } from '@/types/api';

interface CustomizeItemModalProps {
  visible: boolean;
  item: MenuItem | null;
  cafeName: string;
  currency?: string;
  outletClosed?: boolean;
  onClose: () => void;
  onConfirmAdd: (cartItem: Omit<CartItem, 'key'>) => void;
}

export function CustomizeItemModal({
  visible,
  item,
  cafeName,
  currency = 'INR',
  outletClosed = false,
  onClose,
  onConfirmAdd,
}: CustomizeItemModalProps) {
  const theme = useTheme();

  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [selectedAddonsByGroup, setSelectedAddonsByGroup] = useState<
    Record<number, number[]>
  >({});
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!item || !visible) return;
    const defaultVariant =
      item.variants?.find((v) => v.is_default) ?? item.variants?.[0] ?? null;
    setSelectedVariantId(defaultVariant ? defaultVariant.variant_id : null);
    setSelectedAddonsByGroup({});
    setQuantity(1);
    setNotes('');
    setValidationError(null);
  }, [item, visible]);

  const variants = item?.variants ?? [];
  const addonGroups = item?.addon_groups ?? [];

  const activeVariant = useMemo(
    () => variants.find((v) => v.variant_id === selectedVariantId) ?? null,
    [selectedVariantId, variants],
  );

  const unitPrice = activeVariant ? activeVariant.price : item?.base_price ?? 0;

  const chosenAddons = useMemo<CartAddonSnapshot[]>(() => {
    const result: CartAddonSnapshot[] = [];
    for (const group of addonGroups) {
      const selectedIds = selectedAddonsByGroup[group.group_id] ?? [];
      for (const addon of group.addons ?? []) {
        if (selectedIds.includes(addon.addon_id)) {
          result.push({
            addon_id: addon.addon_id,
            name: addon.name,
            price: addon.price,
          });
        }
      }
    }
    return result;
  }, [addonGroups, selectedAddonsByGroup]);

  const addonsTotal = useMemo(
    () => chosenAddons.reduce((sum, addon) => sum + addon.price, 0),
    [chosenAddons],
  );

  const totalPrice = (unitPrice + addonsTotal) * quantity;

  const toggleAddon = (groupId: number, maxSelect: number, addon: Addon) => {
    if (!addon.is_available) return;
    setValidationError(null);

    setSelectedAddonsByGroup((prev) => {
      const current = prev[groupId] ?? [];
      const exists = current.includes(addon.addon_id);
      if (exists) {
        return {
          ...prev,
          [groupId]: current.filter((id) => id !== addon.addon_id),
        };
      }
      if (maxSelect === 1) {
        return {
          ...prev,
          [groupId]: [addon.addon_id],
        };
      }
      if (maxSelect > 0 && current.length >= maxSelect) {
        return prev;
      }
      return {
        ...prev,
        [groupId]: [...current, addon.addon_id],
      };
    });
  };

  const handleSubmit = () => {
    if (!item) return;

    for (const group of addonGroups) {
      const count = (selectedAddonsByGroup[group.group_id] ?? []).length;
      if (group.min_select > 0 && count < group.min_select) {
        setValidationError(
          `Please choose at least ${group.min_select} option(s) for "${group.name}".`,
        );
        return;
      }
    }

    onConfirmAdd({
      cafeId: item.cafe_id,
      cafeName,
      itemId: item.item_id,
      itemName: item.name,
      variantId: activeVariant ? activeVariant.variant_id : null,
      variantLabel: activeVariant ? activeVariant.label : null,
      unitPrice,
      addons: chosenAddons,
      addonsTotal,
      quantity,
      notes: notes.trim() ? notes.trim() : null,
      isVeg: item.is_veg,
    });
  };

  const isOrderable =
    Boolean(item) &&
    !outletClosed &&
    item?.is_available !== false &&
    item?.is_orderable !== false;

  return (
    <SheetModal
      visible={visible && Boolean(item)}
      onClose={onClose}
      title={item?.name || 'Item Details'}
      subtitle={cafeName}
      footer={
        item ? (
          <View style={styles.footerBar}>
            <View style={[styles.qtyBox, { borderColor: theme.border }]}>
              <Pressable
                hitSlop={8}
                onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                style={styles.qtyBtn}>
                <Ionicons name="remove" size={18} color={theme.text} />
              </Pressable>
              <Text style={[styles.qtyValue, { color: theme.text }]}>{quantity}</Text>
              <Pressable
                hitSlop={8}
                onPress={() => setQuantity((q) => Math.min(99, q + 1))}
                style={styles.qtyBtn}>
                <Ionicons name="add" size={18} color={theme.text} />
              </Pressable>
            </View>

            <View style={styles.flex}>
              <Button
                title={
                  isOrderable
                    ? `Add • ${formatCurrency(totalPrice, currency)}`
                    : outletClosed
                      ? 'Outlet Closed'
                      : 'Unavailable'
                }
                disabled={!isOrderable}
                onPress={handleSubmit}
                fullWidth
              />
            </View>
          </View>
        ) : null
      }>
      {item ? (
        <View style={styles.body}>
          {item.image_url ? (
            <Image
              source={{ uri: item.image_url }}
              style={[styles.heroImg, { backgroundColor: theme.surfaceElevated }]}
              contentFit="cover"
            />
          ) : null}

          <View style={styles.badgesRow}>
            <Badge
              label={item.is_veg ? 'Veg' : 'Non-Veg'}
              tone={item.is_veg ? 'success' : 'danger'}
              dot
            />
            {item.prep_time_min ? (
              <Badge label={`${item.prep_time_min} min prep`} tone="neutral" />
            ) : null}
            {!item.is_available ? (
              <Badge label="Sold Out" tone="danger" />
            ) : item.within_schedule === false ? (
              <Badge label={item.schedule_status || 'Outside schedule'} tone="warning" />
            ) : null}
          </View>

          {item.description ? (
            <Text style={[styles.description, { color: theme.textSecondary }]}>
              {item.description}
            </Text>
          ) : null}

          {variants.length > 0 ? (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Choose Size / Variant
              </Text>
              <View style={styles.optionList}>
                {variants.map((variant) => {
                  const selected = variant.variant_id === selectedVariantId;
                  return (
                    <Pressable
                      key={variant.variant_id}
                      onPress={() => setSelectedVariantId(variant.variant_id)}
                      style={[
                        styles.optionRow,
                        {
                          backgroundColor: selected
                            ? theme.primarySoft
                            : theme.surface,
                          borderColor: selected ? theme.primary : theme.border,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.optionLabel,
                          { color: selected ? theme.primary : theme.text },
                        ]}>
                        {variant.label}
                      </Text>
                      <Text style={[styles.optionPrice, { color: theme.text }]}>
                        {formatCurrency(variant.price, currency)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {addonGroups.map((group) => {
            const selectedIds = selectedAddonsByGroup[group.group_id] ?? [];
            const ruleLabel =
              group.min_select > 0
                ? `Required • ${group.min_select} to ${group.max_select || 'any'}`
                : group.max_select > 0
                  ? `Optional • Up to ${group.max_select}`
                  : 'Optional';

            return (
              <View key={group.group_id} style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    {group.name}
                  </Text>
                  <Badge
                    label={ruleLabel}
                    tone={
                      group.min_select > 0 && selectedIds.length < group.min_select
                        ? 'warning'
                        : 'neutral'
                    }
                  />
                </View>

                <View style={styles.optionList}>
                  {(group.addons ?? []).map((addon) => {
                    const selected = selectedIds.includes(addon.addon_id);
                    return (
                      <Pressable
                        key={addon.addon_id}
                        disabled={!addon.is_available}
                        onPress={() =>
                          toggleAddon(group.group_id, group.max_select, addon)
                        }
                        style={[
                          styles.optionRow,
                          {
                            backgroundColor: selected
                              ? theme.primarySoft
                              : theme.surface,
                            borderColor: selected ? theme.primary : theme.border,
                            opacity: addon.is_available ? 1 : 0.45,
                          },
                        ]}>
                        <View style={styles.addonLeft}>
                          <Ionicons
                            name={
                              selected
                                ? 'checkbox'
                                : group.max_select === 1
                                  ? 'radio-button-off'
                                  : 'square-outline'
                            }
                            size={19}
                            color={selected ? theme.primary : theme.textMuted}
                          />
                          <Text style={[styles.optionLabel, { color: theme.text }]}>
                            {addon.name}
                            {!addon.is_available ? ' (Out of stock)' : ''}
                          </Text>
                        </View>
                        <Text style={[styles.optionPrice, { color: theme.text }]}>
                          +{formatCurrency(addon.price, currency)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}

          <TextField
            label="Cooking Notes (Optional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="e.g. Less spicy, extra hot, no onions"
            maxLength={500}
            multiline
          />

          {validationError ? (
            <View
              style={[
                styles.errBanner,
                { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
              ]}>
              <Text style={[styles.errText, { color: theme.danger }]}>
                {validationError}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: Spacing.md,
  },
  heroImg: {
    width: '100%',
    height: 170,
    borderRadius: Radius.lg,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
  },
  section: {
    gap: Spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  optionList: {
    gap: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 3,
    gap: Spacing.sm,
  },
  addonLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  optionLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  optionPrice: {
    fontSize: 14,
    fontWeight: '700',
  },
  errBanner: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
  },
  errText: {
    fontSize: 13,
    fontWeight: '700',
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  qtyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    height: 44,
    paddingHorizontal: 6,
    gap: 8,
  },
  qtyBtn: {
    padding: 6,
  },
  qtyValue: {
    fontSize: 16,
    fontWeight: '800',
    minWidth: 22,
    textAlign: 'center',
  },
  flex: {
    flex: 1,
  },
});
