import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, managerApi } from '@/api';
import { Badge } from '@/components/ui/Badge';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Addon, AddonGroup, MenuItem } from '@/types/api';

interface QuickStockModalProps {
  visible: boolean;
  onClose: () => void;
}

type StockTab = 'items' | 'addons';

export function QuickStockModal({ visible, onClose }: QuickStockModalProps) {
  const theme = useTheme();
  const [tab, setTab] = useState<StockTab>('items');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<MenuItem[]>([]);
  const [groups, setGroups] = useState<AddonGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadStock = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [itemsRes, groupsRes] = await Promise.all([
        managerApi.listMenuItems({ limit: 200 }),
        managerApi.listAddonGroups({ limit: 200 }),
      ]);
      setItems(itemsRes.menu_items ?? []);
      setGroups(groupsRes.addon_groups ?? []);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load stock status',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      void loadStock();
    }
  }, [visible, loadStock]);

  const toggleItem = async (item: MenuItem) => {
    setBusyKey(`item-${item.item_id}`);
    try {
      const res = await managerApi.toggleMenuItemAvailability(
        item.item_id,
        !item.is_available,
      );
      setItems((prev) =>
        prev.map((m) =>
          m.item_id === item.item_id ? { ...m, ...res.menu_item } : m,
        ),
      );
    } catch (err) {
      Alert.alert(
        'Stock Update Failed',
        err instanceof Error ? err.message : 'Unable to update item availability',
      );
    } finally {
      setBusyKey(null);
    }
  };

  const toggleAddon = async (addon: Addon) => {
    setBusyKey(`addon-${addon.addon_id}`);
    try {
      const res = await managerApi.toggleAddonAvailability(
        addon.addon_id,
        !addon.is_available,
      );
      setGroups((prev) =>
        prev.map((grp) => ({
          ...grp,
          addons: (grp.addons ?? []).map((a) =>
            a.addon_id === addon.addon_id ? res.addon : a,
          ),
        })),
      );
    } catch (err) {
      Alert.alert(
        'Stock Update Failed',
        err instanceof Error ? err.message : 'Unable to update add-on availability',
      );
    } finally {
      setBusyKey(null);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredItems = items.filter(
    (m) =>
      !q ||
      m.name.toLowerCase().includes(q) ||
      (m.category_name ?? '').toLowerCase().includes(q),
  );

  const flattenedAddons = groups.flatMap((grp) =>
    (grp.addons ?? [])
      .filter(
        (a) =>
          !q ||
          a.name.toLowerCase().includes(q) ||
          grp.name.toLowerCase().includes(q),
      )
      .map((addon) => ({ addon, groupName: grp.name })),
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <SafeAreaView
        edges={['top', 'left', 'right', 'bottom']}
        style={[styles.safe, { backgroundColor: theme.background }]}>
        <View style={[styles.topBar, { borderBottomColor: theme.border }]}>
          <View>
            <Text style={[styles.title, { color: theme.text }]}>
              Quick 86 / Stock Toggles
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              Tap to mark items or add-ons In / Out of Stock
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close stock toggles"
            hitSlop={10}
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}>
            <Ionicons name="close" size={20} color={theme.text} />
          </Pressable>
        </View>

        <View style={styles.controls}>
          <ChipSelector
            value={tab}
            onChange={setTab}
            options={[
              { value: 'items', label: `Menu Items (${items.length})` },
              {
                value: 'addons',
                label: `Add-ons (${groups.reduce((sum, g) => sum + (g.addons?.length ?? 0), 0)})`,
              },
            ]}
          />

          <View
            style={[
              styles.searchRow,
              { backgroundColor: theme.surface, borderColor: theme.borderStrong },
            ]}>
            <Ionicons name="search" size={18} color={theme.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={`Search ${tab === 'items' ? 'menu items' : 'add-ons'}…`}
              placeholderTextColor={theme.textMuted}
              style={[styles.searchInput, { color: theme.text }]}
              clearButtonMode="while-editing"
            />
          </View>
        </View>

        {loading && items.length === 0 ? (
          <LoadingState message="Loading stock catalog…" />
        ) : error && items.length === 0 ? (
          <View style={styles.centerPad}>
            <ErrorState
              title="Could not load stock"
              message={error}
              onRetry={() => void loadStock()}
            />
          </View>
        ) : tab === 'items' ? (
          <FlatList
            data={filteredItems}
            keyExtractor={(item) => String(item.item_id)}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <EmptyState
                icon="fast-food-outline"
                title="No matching menu items"
                description="Try clearing your search filter."
              />
            }
            renderItem={({ item }) => {
              const busy = busyKey === `item-${item.item_id}`;
              return (
                <View
                  style={[
                    styles.rowCard,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      {item.name}
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      {item.category_name || 'Uncategorized'}
                    </Text>
                  </View>
                  <Pressable
                    disabled={busy}
                    onPress={() => void toggleItem(item)}
                    style={[
                      styles.togglePill,
                      {
                        backgroundColor: item.is_available
                          ? theme.successSoft
                          : theme.dangerSoft,
                        opacity: busy ? 0.6 : 1,
                      },
                    ]}>
                    <Badge
                      label={item.is_available ? 'In Stock' : 'Out of Stock'}
                      tone={item.is_available ? 'success' : 'danger'}
                    />
                  </Pressable>
                </View>
              );
            }}
          />
        ) : (
          <FlatList
            data={flattenedAddons}
            keyExtractor={(entry) => String(entry.addon.addon_id)}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <EmptyState
                icon="options-outline"
                title="No matching add-ons"
                description="Try clearing your search filter."
              />
            }
            renderItem={({ item: entry }) => {
              const { addon, groupName } = entry;
              const busy = busyKey === `addon-${addon.addon_id}`;
              return (
                <View
                  style={[
                    styles.rowCard,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      {addon.name}
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      {groupName}
                    </Text>
                  </View>
                  <Pressable
                    disabled={busy}
                    onPress={() => void toggleAddon(addon)}
                    style={{ opacity: busy ? 0.6 : 1 }}>
                    <Badge
                      label={addon.is_available ? 'In Stock' : 'Out of Stock'}
                      tone={addon.is_available ? 'success' : 'danger'}
                    />
                  </Pressable>
                </View>
              );
            }}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: {
    padding: Spacing.lg,
    gap: Spacing.md,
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
  centerPad: {
    padding: Spacing.lg,
  },
  listContent: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xl,
    gap: Spacing.sm,
  },
  rowCard: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  rowSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  togglePill: {
    borderRadius: Radius.full,
  },
});
