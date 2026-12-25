import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, type ScopedMenuApi } from '@/api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SheetModal } from '@/components/ui/SheetModal';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { SwitchRow } from '@/components/ui/SwitchRow';
import { TextField } from '@/components/ui/TextField';
import { formatCurrency } from '@/constants/orders';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { ItemVariant, MenuItem } from '@/types/api';

interface VariantsModalProps {
  item: MenuItem | null;
  menuApi: ScopedMenuApi;
  currency: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
}

export function VariantsModal({
  item,
  menuApi,
  currency,
  onClose,
  onChanged,
}: VariantsModalProps) {
  const theme = useTheme();
  const [variants, setVariants] = useState<ItemVariant[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editingVariant, setEditingVariant] = useState<ItemVariant | null>(null);
  const [label, setLabel] = useState('');
  const [price, setPrice] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchVariants = useCallback(async () => {
    if (!item) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await menuApi.listVariants(item.item_id);
      setVariants(res.variants ?? []);
    } catch (err) {
      setLoadError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load variants',
      );
    } finally {
      setLoading(false);
    }
  }, [item, menuApi]);

  useEffect(() => {
    if (!item) return;
    setEditingVariant(null);
    setLabel('');
    setPrice(String(item.base_price ?? ''));
    setIsDefault((item.variants ?? []).length === 0);
    setFormError(null);
    void fetchVariants();
  }, [fetchVariants, item]);

  if (!item) return null;

  const resetForm = (nextVariantsCount: number) => {
    setEditingVariant(null);
    setLabel('');
    setPrice(String(item.base_price ?? ''));
    setIsDefault(nextVariantsCount === 0);
    setFormError(null);
  };

  const handleSaveVariant = async () => {
    setFormError(null);
    const trimmed = label.trim();
    const numPrice = Number(price);
    if (!trimmed) {
      setFormError('Variant label is required (e.g. Large 360ml).');
      return;
    }
    if (price.trim() === '' || Number.isNaN(numPrice) || numPrice < 0) {
      setFormError('Enter a valid price (0 or greater).');
      return;
    }

    setSubmitting(true);
    try {
      if (editingVariant) {
        await menuApi.updateVariant(item.item_id, editingVariant.variant_id, {
          label: trimmed,
          price: numPrice,
          is_default: isDefault,
        });
      } else {
        await menuApi.addVariant(item.item_id, {
          label: trimmed,
          price: numPrice,
          is_default: isDefault,
        });
      }
      await fetchVariants();
      await onChanged();
      resetForm(variants.length + (editingVariant ? 0 : 1));
    } catch (err) {
      setFormError(
        err instanceof ApiClientError ? err.message : 'Failed to save variant',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetDefault = async (variant: ItemVariant) => {
    setBusyId(variant.variant_id);
    try {
      await menuApi.updateVariant(item.item_id, variant.variant_id, {
        is_default: true,
      });
      await fetchVariants();
      await onChanged();
    } catch (err) {
      Alert.alert(
        'Failed',
        err instanceof ApiClientError ? err.message : 'Could not set default',
      );
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = (variant: ItemVariant) => {
    Alert.alert(`Delete "${variant.label}"?`, 'Remove this portion/size option?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setBusyId(variant.variant_id);
          void menuApi
            .deleteVariant(item.item_id, variant.variant_id)
            .then(async () => {
              if (editingVariant?.variant_id === variant.variant_id) {
                resetForm(Math.max(0, variants.length - 1));
              }
              await fetchVariants();
              await onChanged();
            })
            .catch((err) => {
              Alert.alert(
                'Delete Failed',
                err instanceof ApiClientError
                  ? err.message
                  : 'Unable to delete variant',
              );
            })
            .finally(() => setBusyId(null));
        },
      },
    ]);
  };

  return (
    <SheetModal
      visible={Boolean(item)}
      onClose={onClose}
      title={`Variants — ${item.name}`}
      subtitle={`Base price: ${formatCurrency(item.base_price, currency)}. Add sizes or portions below.`}>
      <Card elevated>
        <View style={styles.formHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {editingVariant
              ? `Edit "${editingVariant.label}"`
              : 'Add New Variant'}
          </Text>
          {editingVariant ? (
            <Button
              title="Cancel Edit"
              size="sm"
              variant="ghost"
              onPress={() => resetForm(variants.length)}
            />
          ) : null}
        </View>

        {formError ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
            ]}>
            <Text style={[styles.errorText, { color: theme.danger }]}>
              {formError}
            </Text>
          </View>
        ) : null}

        <TextField
          label="Label"
          value={label}
          onChangeText={setLabel}
          placeholder="e.g. Large (360ml)"
        />

        <TextField
          label="Price"
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />

        <SwitchRow
          label="Default Variant"
          value={isDefault}
          onValueChange={setIsDefault}
        />

        <Button
          title={editingVariant ? 'Save Variant' : 'Add Variant'}
          onPress={() => void handleSaveVariant()}
          loading={submitting}
          fullWidth
          leftIcon={
            <Ionicons
              name={editingVariant ? 'save-outline' : 'add'}
              size={18}
              color={theme.onPrimary}
            />
          }
        />
      </Card>

      {loading && variants.length === 0 ? (
        <LoadingState message="Loading variants…" />
      ) : loadError ? (
        <ErrorState
          title="Could not load variants"
          message={loadError}
          onRetry={() => void fetchVariants()}
        />
      ) : variants.length === 0 ? (
        <EmptyState
          icon="resize-outline"
          title="No variants configured"
          description="Customers will order this item at its base price."
        />
      ) : (
        <View style={styles.list}>
          {variants.map((v) => {
            const busy = busyId === v.variant_id;
            return (
              <Card key={v.variant_id} style={styles.variantCard}>
                <View style={styles.variantTop}>
                  <View style={styles.variantTitleRow}>
                    <Text style={[styles.variantLabel, { color: theme.text }]}>
                      {v.label}
                    </Text>
                    {v.is_default ? <Badge label="Default" tone="accent" /> : null}
                  </View>
                  <Text style={[styles.variantPrice, { color: theme.text }]}>
                    {formatCurrency(v.price, currency)}
                  </Text>
                </View>

                <View style={styles.variantActions}>
                  {!v.is_default ? (
                    <Button
                      title="Make Default"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onPress={() => void handleSetDefault(v)}
                      leftIcon={
                        <Ionicons name="star-outline" size={14} color={theme.text} />
                      }
                    />
                  ) : null}
                  <Button
                    title="Edit"
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onPress={() => {
                      setEditingVariant(v);
                      setLabel(v.label);
                      setPrice(String(v.price));
                      setIsDefault(v.is_default);
                      setFormError(null);
                    }}
                  />
                  <Button
                    title="Delete"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onPress={() => confirmDelete(v)}
                    leftIcon={
                      <Ionicons name="trash-outline" size={14} color={theme.danger} />
                    }
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  formHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  errorBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: Spacing.md,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  list: {
    gap: Spacing.sm,
  },
  variantCard: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  variantTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  variantTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  variantLabel: {
    fontSize: 15,
    fontWeight: '800',
  },
  variantPrice: {
    fontSize: 15,
    fontWeight: '800',
  },
  variantActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs + 2,
  },
});
