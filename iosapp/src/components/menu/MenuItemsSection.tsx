import React, { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, type ScopedMenuApi } from '@/api';
import { ItemAddonGroupsModal } from '@/components/menu/ItemAddonGroupsModal';
import { MenuItemFormModal } from '@/components/menu/MenuItemFormModal';
import { VariantsModal } from '@/components/menu/VariantsModal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { EmptyState } from '@/components/ui/StateViews';
import { formatCurrency } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { AddonGroup, Category, MenuItem } from '@/types/api';

interface MenuItemsSectionProps {
  items: MenuItem[];
  categories: Category[];
  addonGroups: AddonGroup[];
  menuApi: ScopedMenuApi;
  currency: string;
  onChanged: () => Promise<void>;
}

type DietStockFilter = 'all' | 'veg' | 'nonveg' | 'in' | 'out';

export function MenuItemsSection({
  items,
  categories,
  addonGroups,
  menuApi,
  currency,
  onChanged,
}: MenuItemsSectionProps) {
  const theme = useTheme();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [dietStockFilter, setDietStockFilter] = useState<DietStockFilter>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [variantsItem, setVariantsItem] = useState<MenuItem | null>(null);
  const [addonsItem, setAddonsItem] = useState<MenuItem | null>(null);
  const [busyToggleId, setBusyToggleId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter && String(item.category_id) !== categoryFilter) {
        return false;
      }
      if (dietStockFilter === 'veg' && !item.is_veg) return false;
      if (dietStockFilter === 'nonveg' && item.is_veg) return false;
      if (dietStockFilter === 'in' && !item.is_available) return false;
      if (dietStockFilter === 'out' && item.is_available) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !(item.description ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, categoryFilter, dietStockFilter, search]);

  const openCreate = () => {
    if (categories.length === 0) {
      Alert.alert(
        'Category Required',
        'Create at least one category in the Categories tab before adding a dish.',
      );
      return;
    }
    setEditingItem(null);
    setFormOpen(true);
  };

  const openEdit = (item: MenuItem) => {
    setEditingItem(item);
    setFormOpen(true);
  };

  const handleToggleAvailability = async (item: MenuItem) => {
    setBusyToggleId(item.item_id);
    try {
      await menuApi.toggleMenuItemAvailability(item.item_id, !item.is_available);
      await onChanged();
    } catch (err) {
      Alert.alert(
        'Stock Update Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to update availability',
      );
    } finally {
      setBusyToggleId(null);
    }
  };

  const confirmDelete = (item: MenuItem) => {
    Alert.alert(
      `Delete "${item.name}"?`,
      'This removes the dish from your active menu while preserving historical order records.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Item',
          style: 'destructive',
          onPress: () => {
            void menuApi
              .deleteMenuItem(item.item_id)
              .then(() => onChanged())
              .catch((err) => {
                Alert.alert(
                  'Delete Failed',
                  err instanceof ApiClientError
                    ? err.message
                    : 'Unable to delete item',
                );
              });
          },
        },
      ],
    );
  };

  return (
    <View style={styles.section}>
      <View style={styles.topRow}>
        <View style={styles.topCopy}>
          <Text style={[styles.heading, { color: theme.text }]}>
            Menu Items ({filtered.length})
          </Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>
            Add, edit, price, schedule, and manage stock.
          </Text>
        </View>
        <Button
          title="Add Item"
          size="sm"
          onPress={openCreate}
          leftIcon={<Ionicons name="add" size={16} color={theme.onPrimary} />}
        />
      </View>

      {/* Search & Filters */}
      <View
        style={[
          styles.searchRow,
          { backgroundColor: theme.surface, borderColor: theme.borderStrong },
        ]}>
        <Ionicons name="search" size={18} color={theme.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search dishes…"
          placeholderTextColor={theme.textMuted}
          style={[styles.searchInput, { color: theme.text }]}
          clearButtonMode="while-editing"
        />
      </View>

      {categories.length > 0 ? (
        <ChipSelector
          value={categoryFilter}
          onChange={setCategoryFilter}
          options={[
            { value: '', label: 'All Categories' },
            ...categories.map((c) => ({
              value: String(c.category_id),
              label: c.name,
            })),
          ]}
        />
      ) : null}

      <ChipSelector
        value={dietStockFilter}
        onChange={setDietStockFilter}
        options={[
          { value: 'all', label: 'All' },
          { value: 'veg', label: 'Veg' },
          { value: 'nonveg', label: 'Non-Veg' },
          { value: 'in', label: 'In Stock' },
          { value: 'out', label: 'Out of Stock' },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon="fast-food-outline"
          title="No menu items found"
          description={
            categories.length === 0
              ? 'Create a category first in the Categories tab.'
              : 'Add a menu item or clear your search/filters.'
          }
          actionLabel={categories.length > 0 ? 'Add Menu Item' : undefined}
          onAction={categories.length > 0 ? openCreate : undefined}
        />
      ) : (
        <View style={styles.list}>
          {filtered.map((item) => {
            const toggling = busyToggleId === item.item_id;
            return (
              <Card key={item.item_id} style={styles.itemCard}>
                <View style={styles.itemHeader}>
                  <View style={styles.itemTitleCluster}>
                    <View
                      style={[
                        styles.vegDot,
                        {
                          backgroundColor: item.is_veg
                            ? theme.success
                            : theme.danger,
                        },
                      ]}
                    />
                    <Text style={[styles.itemName, { color: theme.text }]}>
                      {item.name}
                    </Text>
                  </View>
                  <Text style={[styles.itemPrice, { color: theme.text }]}>
                    {formatCurrency(item.base_price, currency)}
                  </Text>
                </View>

                <View style={styles.badgesRow}>
                  <Badge
                    label={item.category_name || 'No Category'}
                    tone="neutral"
                  />
                  <Badge
                    label={item.is_available ? 'In Stock' : 'Out of Stock'}
                    tone={item.is_available ? 'success' : 'danger'}
                    dot
                  />
                  {item.available_from || item.available_to ? (
                    <Badge
                      label={`${(item.available_from ?? '00:00').slice(0, 5)}–${(item.available_to ?? '23:59').slice(0, 5)}`}
                      tone={item.within_schedule ? 'info' : 'warning'}
                    />
                  ) : null}
                </View>

                {item.description ? (
                  <Text
                    style={[styles.itemDesc, { color: theme.textSecondary }]}
                    numberOfLines={2}>
                    {item.description}
                  </Text>
                ) : null}

                <Text style={[styles.itemMeta, { color: theme.textMuted }]}>
                  {item.variants?.length ?? 0} variant(s) •{' '}
                  {item.addon_groups?.length ?? 0} add-on group(s)
                  {item.prep_time_min != null ? ` • ${item.prep_time_min}m prep` : ''}
                </Text>

                <View style={styles.actionsRow}>
                  <Button
                    title={item.is_available ? 'Mark Out' : 'Mark In'}
                    size="sm"
                    variant={item.is_available ? 'secondary' : 'primary'}
                    loading={toggling}
                    onPress={() => void handleToggleAvailability(item)}
                  />
                  <Button
                    title="Variants"
                    size="sm"
                    variant="outline"
                    onPress={() => setVariantsItem(item)}
                  />
                  <Button
                    title="Add-ons"
                    size="sm"
                    variant="outline"
                    onPress={() => setAddonsItem(item)}
                  />
                  <Button
                    title="Edit"
                    size="sm"
                    variant="outline"
                    onPress={() => openEdit(item)}
                    leftIcon={
                      <Ionicons
                        name="create-outline"
                        size={14}
                        color={theme.text}
                      />
                    }
                  />
                  <Button
                    title="Delete"
                    size="sm"
                    variant="ghost"
                    onPress={() => confirmDelete(item)}
                    leftIcon={
                      <Ionicons
                        name="trash-outline"
                        size={14}
                        color={theme.danger}
                      />
                    }
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}

      <MenuItemFormModal
        visible={formOpen}
        editing={editingItem}
        categories={categories}
        menuApi={menuApi}
        onClose={() => setFormOpen(false)}
        onSaved={onChanged}
      />

      <VariantsModal
        item={variantsItem}
        menuApi={menuApi}
        currency={currency}
        onClose={() => setVariantsItem(null)}
        onChanged={onChanged}
      />

      <ItemAddonGroupsModal
        item={addonsItem}
        addonGroups={addonGroups}
        menuApi={menuApi}
        onClose={() => setAddonsItem(null)}
        onChanged={onChanged}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  topCopy: {
    flex: 1,
    gap: 2,
  },
  heading: {
    fontSize: 17,
    fontWeight: '800',
  },
  sub: {
    fontSize: 12,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.md,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: Spacing.sm,
  },
  list: {
    gap: Spacing.md,
  },
  itemCard: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  itemTitleCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  vegDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  itemName: {
    fontSize: 16,
    fontWeight: '800',
    flex: 1,
  },
  itemPrice: {
    fontSize: 16,
    fontWeight: '800',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  itemDesc: {
    fontSize: 13,
    lineHeight: 18,
  },
  itemMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs + 2,
    paddingTop: 2,
  },
});
