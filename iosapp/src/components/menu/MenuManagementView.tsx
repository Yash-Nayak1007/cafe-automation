import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import {
  ApiClientError,
  createScopedMenuApi,
  type StaffApiPrefix,
} from '@/api';
import { AddonGroupsSection } from '@/components/menu/AddonGroupsSection';
import { CategoriesSection } from '@/components/menu/CategoriesSection';
import { MenuItemsSection } from '@/components/menu/MenuItemsSection';
import { Button } from '@/components/ui/Button';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ColdStartBanner } from '@/components/ui/ColdStartBanner';
import { RoleHeader } from '@/components/ui/RoleHeader';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { ErrorState, LoadingState } from '@/components/ui/StateViews';
import type { AppPortal } from '@/constants/roles';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import type { AddonGroup, Category, MenuItem } from '@/types/api';

type MenuTab = 'items' | 'categories' | 'addons';

interface MenuManagementViewProps {
  headerPortal: AppPortal;
  apiPrefix: StaffApiPrefix;
}

export function MenuManagementView({
  headerPortal,
  apiPrefix,
}: MenuManagementViewProps) {
  const theme = useTheme();
  const { cafe, serverWaking } = useAuth();
  const currency = cafe?.currency ?? 'INR';

  const menuApi = useMemo(() => createScopedMenuApi(apiPrefix), [apiPrefix]);

  const [tab, setTab] = useState<MenuTab>('items');
  const [categories, setCategories] = useState<Category[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [addonGroups, setAddonGroups] = useState<AddonGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const [catsRes, itemsRes, groupsRes] = await Promise.all([
          menuApi.listCategories({ limit: 200 }),
          menuApi.listMenuItems({ limit: 200 }),
          menuApi.listAddonGroups({ limit: 200 }),
        ]);
        setCategories(catsRes.categories ?? []);
        setMenuItems(itemsRes.menu_items ?? []);
        setAddonGroups(groupsRes.addon_groups ?? []);
        setError(null);
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Failed to load menu catalog',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [menuApi],
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const hasInitialData =
    categories.length > 0 || menuItems.length > 0 || addonGroups.length > 0;

  if (loading && !hasInitialData) {
    return (
      <ScreenContainer edges={['top', 'left', 'right']}>
        <RoleHeader portal={headerPortal} />
        <LoadingState message="Loading menu catalog…" serverWaking={serverWaking} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      edges={['top', 'left', 'right']}
      scroll
      refreshing={refreshing}
      onRefresh={() => void loadAll(true)}>
      <RoleHeader portal={headerPortal} />
      <ColdStartBanner visible={serverWaking} />

      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <Text style={[styles.title, { color: theme.text }]}>Menu Catalog</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Manage items, categories, variants & add-on groups.
          </Text>
        </View>
        <Button
          title="Sync"
          variant="outline"
          size="sm"
          loading={refreshing}
          onPress={() => void loadAll(true)}
          leftIcon={
            <Ionicons name="refresh-outline" size={16} color={theme.text} />
          }
        />
      </View>

      <ChipSelector
        value={tab}
        onChange={setTab}
        options={[
          { value: 'items', label: `Items (${menuItems.length})` },
          { value: 'categories', label: `Categories (${categories.length})` },
          { value: 'addons', label: `Add-ons (${addonGroups.length})` },
        ]}
      />

      {error && !hasInitialData ? (
        <ErrorState
          title="Could Not Load Menu"
          message={error}
          onRetry={() => void loadAll(true)}
        />
      ) : tab === 'items' ? (
        <MenuItemsSection
          items={menuItems}
          categories={categories}
          addonGroups={addonGroups}
          menuApi={menuApi}
          currency={currency}
          onChanged={() => loadAll(false)}
        />
      ) : tab === 'categories' ? (
        <CategoriesSection
          categories={categories}
          menuApi={menuApi}
          onChanged={() => loadAll(false)}
        />
      ) : (
        <AddonGroupsSection
          addonGroups={addonGroups}
          menuApi={menuApi}
          currency={currency}
          onChanged={() => loadAll(false)}
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
  },
});
