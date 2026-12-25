import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { ApiClientError, customerApi } from '@/api';
import {
  Badge,
  Card,
  CartFloatingBar,
  ChipSelector,
  ColdStartBanner,
  CustomizeItemModal,
  EmptyState,
  ErrorState,
  HeaderBar,
  LoadingState,
  MenuItemRow,
  ScreenContainer,
  TextField,
} from '@/components';
import type { CartItem, CartScope } from '@/context/CartContext';
import { Radius, Spacing } from '@/constants/theme';
import { useCart } from '@/hooks/useCart';
import { useServerWaking } from '@/hooks/useServerWaking';
import { useTheme } from '@/hooks/useTheme';
import type {
  CustomerMenuCategory,
  MenuItem,
  PublicCafe,
} from '@/types/api';

export default function CafeMenuScreen() {
  const theme = useTheme();
  const router = useRouter();
  const serverWaking = useServerWaking();
  const { cafeId, table, routeType } = useLocalSearchParams<{
    cafeId: string;
    table?: string;
    routeType?: string;
  }>();

  const numericCafeId = Number(cafeId);
  const {
    items: cartItems,
    tableNo,
    setTableNo,
    hasConflictWithScope,
    addItem,
  } = useCart();

  const [cafe, setCafe] = useState<PublicCafe | null>(null);
  const [categories, setCategories] = useState<CustomerMenuCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [vegOnly, setVegOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [activeItem, setActiveItem] = useState<MenuItem | null>(null);

  useEffect(() => {
    if (typeof table === 'string' && table.trim()) {
      setTableNo(table.trim());
    }
  }, [setTableNo, table]);

  const loadMenu = useCallback(
    async (isRefresh = false) => {
      if (!Number.isInteger(numericCafeId) || numericCafeId <= 0) {
        setError('Invalid cafe ID.');
        setLoading(false);
        return;
      }

      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const cleanTable = (typeof table === 'string' ? table : tableNo).trim();
        const [cafeRes, menuRes] = await Promise.all([
          customerApi.getCafe(numericCafeId, cleanTable || undefined),
          customerApi.getCafeMenu(numericCafeId),
        ]);
        setCafe(cafeRes.cafe ?? menuRes.cafe);
        setCategories(menuRes.categories ?? []);
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load cafe menu.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [numericCafeId, table, tableNo],
  );

  useEffect(() => {
    void loadMenu(false);
  }, [loadMenu]);

  const cartScope = useMemo<CartScope | null>(() => {
    if (!cafe) return null;
    const isStall = routeType === 'stall' || cafe.outlet_type === 'stall';
    return {
      type: 'cafe',
      id: cafe.cafe_id,
      name: cafe.name,
      routePrefix: isStall ? 's' : 'c',
      currency: cafe.currency || 'INR',
    };
  }, [cafe, routeType]);

  const qtyByItemId = useMemo(() => {
    const map: Record<number, number> = {};
    for (const entry of cartItems) {
      if (entry.cafeId === numericCafeId) {
        map[entry.itemId] = (map[entry.itemId] ?? 0) + entry.quantity;
      }
    }
    return map;
  }, [cartItems, numericCafeId]);

  const handleAddToCart = (cartItem: Omit<CartItem, 'key'>) => {
    if (!cartScope) return;
    if (cafe && !cafe.is_open) {
      Alert.alert('Cafe Closed', `${cafe.name} is currently closed for orders.`);
      return;
    }
    if (hasConflictWithScope(cartScope)) {
      Alert.alert(
        'Replace Existing Cart?',
        'Your cart already contains items from another cafe or food court. Clear it and add this item?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Replace Cart',
            style: 'destructive',
            onPress: () => {
              addItem(cartScope, cartItem, true);
              setActiveItem(null);
            },
          },
        ],
      );
      return;
    }
    addItem(cartScope, cartItem);
    setActiveItem(null);
  };

  const handleQuickAdd = (item: MenuItem) => {
    if (!cafe) return;
    handleAddToCart({
      cafeId: item.cafe_id,
      cafeName: cafe.name,
      itemId: item.item_id,
      itemName: item.name,
      variantId: null,
      variantLabel: null,
      unitPrice: item.base_price,
      addons: [],
      addonsTotal: 0,
      quantity: 1,
      notes: null,
      isVeg: item.is_veg,
    });
  };

  const filteredCategories = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return categories
      .filter(
        (cat) =>
          selectedCatId === 'all' || String(cat.category_id) === selectedCatId,
      )
      .map((cat) => {
        const items = (cat.items ?? []).filter((item) => {
          if (vegOnly && !item.is_veg) return false;
          if (!needle) return true;
          return (
            item.name.toLowerCase().includes(needle) ||
            (item.description ?? '').toLowerCase().includes(needle)
          );
        });
        return { ...cat, items };
      })
      .filter((cat) => cat.items.length > 0);
  }, [categories, search, selectedCatId, vegOnly]);

  if (loading && !cafe) {
    return (
      <ScreenContainer edges={['top', 'left', 'right']}>
        <HeaderBar title="Cafe Menu" showBack />
        <LoadingState
          message="Loading menu items…"
          serverWaking={serverWaking}
        />
      </ScreenContainer>
    );
  }

  if (error && !cafe) {
    return (
      <ScreenContainer scroll edges={['top', 'left', 'right']}>
        <HeaderBar title="Cafe Menu" showBack />
        <ErrorState
          title="Menu Unavailable"
          message={error}
          onRetry={() => void loadMenu(false)}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      edges={['top', 'left', 'right']}
      contentContainerStyle={{ paddingHorizontal: 0, paddingVertical: 0 }}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadMenu(true)}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }>
        <HeaderBar
          title={cafe?.name || 'Cafe Menu'}
          subtitle={cafe?.cuisine || cafe?.address || undefined}
          showBack
        />

        <ColdStartBanner visible={serverWaking} />

        {cafe ? (
          <Card>
            <View style={styles.cafeMetaRow}>
              <Badge
                label={cafe.is_open ? 'Open for Orders' : 'Currently Closed'}
                tone={cafe.is_open ? 'success' : 'danger'}
                dot
              />
              {cafe.online_incentive_type !== 'none' &&
              cafe.online_incentive_value > 0 ? (
                <Badge
                  label={
                    cafe.online_incentive_type === 'percent'
                      ? `${cafe.online_incentive_value}% off Online Pay`
                      : `${cafe.currency} ${cafe.online_incentive_value} off Online`
                  }
                  tone="info"
                />
              ) : null}
            </View>

            {cafe.table_valid === false ? (
              <View
                style={[
                  styles.warningBanner,
                  { backgroundColor: theme.dangerSoft },
                ]}>
                <Text style={[styles.warningText, { color: theme.danger }]}>
                  {cafe.table_message || 'This table is currently disabled.'}
                </Text>
              </View>
            ) : null}

            <TextField
              label="Table / Pickup Number (Optional)"
              value={tableNo}
              onChangeText={setTableNo}
              placeholder="e.g. T4 or Takeaway"
            />
          </Card>
        ) : null}

        <View style={styles.filterControls}>
          <View style={styles.flex}>
            <TextField
              value={search}
              onChangeText={setSearch}
              placeholder="Search dishes, drinks…"
              leftIcon={
                <Ionicons name="search" size={17} color={theme.textMuted} />
              }
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: vegOnly }}
            onPress={() => setVegOnly((prev) => !prev)}
            style={[
              styles.vegPill,
              {
                backgroundColor: vegOnly ? theme.successSoft : theme.surface,
                borderColor: vegOnly ? theme.success : theme.border,
              },
            ]}>
            <View
              style={[
                styles.vegDot,
                { backgroundColor: '#15803D' },
              ]}
            />
            <Text
              style={[
                styles.vegLabel,
                { color: vegOnly ? theme.success : theme.textSecondary },
              ]}>
              Veg
            </Text>
          </Pressable>
        </View>

        {categories.length > 0 ? (
          <ChipSelector
            value={selectedCatId}
            onChange={setSelectedCatId}
            options={[
              { value: 'all', label: 'All Categories' },
              ...categories.map((cat) => ({
                value: String(cat.category_id),
                label: cat.name,
              })),
            ]}
          />
        ) : null}

        {filteredCategories.length === 0 ? (
          <EmptyState
            icon="fast-food-outline"
            title="No menu items match"
            description="Try removing filters or searching for another item."
          />
        ) : (
          filteredCategories.map((cat) => (
            <View key={cat.category_id} style={styles.categoryGroup}>
              <Text style={[styles.categoryTitle, { color: theme.text }]}>
                {cat.name}
              </Text>
              <View style={styles.itemsCol}>
                {cat.items.map((item) => (
                  <MenuItemRow
                    key={item.item_id}
                    item={item}
                    currency={cafe?.currency}
                    cartQuantity={qtyByItemId[item.item_id] ?? 0}
                    disabledReason={cafe?.is_open ? null : 'Closed'}
                    onSelect={(chosen) => setActiveItem(chosen)}
                    onQuickAdd={handleQuickAdd}
                  />
                ))}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <CartFloatingBar
        onPress={() =>
          router.push({
            pathname: '/cafe/[cafeId]/checkout',
            params: { cafeId: String(numericCafeId) },
          })
        }
      />

      <CustomizeItemModal
        visible={Boolean(activeItem)}
        item={activeItem}
        cafeName={cafe?.name || 'Cafe'}
        currency={cafe?.currency}
        outletClosed={!cafe?.is_open}
        onClose={() => setActiveItem(null)}
        onConfirmAdd={handleAddToCart}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  cafeMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  warningBanner: {
    borderRadius: Radius.md,
    padding: Spacing.sm + 2,
  },
  warningText: {
    fontSize: 13,
    fontWeight: '700',
  },
  filterControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  flex: {
    flex: 1,
  },
  vegPill: {
    height: 46,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  vegDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  vegLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  categoryGroup: {
    gap: Spacing.sm + 2,
  },
  categoryTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  itemsCol: {
    gap: Spacing.sm + 2,
  },
});
