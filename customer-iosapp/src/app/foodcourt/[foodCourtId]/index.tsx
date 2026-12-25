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

import { ApiClientError, foodCourtApi } from '@/api';
import {
  Badge,
  Button,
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
  FoodCourtStallMenu,
  MenuItem,
  PublicFoodCourt,
} from '@/types/api';

export default function FoodCourtMenuScreen() {
  const theme = useTheme();
  const router = useRouter();
  const serverWaking = useServerWaking();
  const { foodCourtId, table } = useLocalSearchParams<{
    foodCourtId: string;
    table?: string;
  }>();

  const numericFcId = Number(foodCourtId);
  const {
    items: cartItems,
    tableNo,
    setTableNo,
    hasConflictWithScope,
    addItem,
  } = useCart();

  const [foodCourt, setFoodCourt] = useState<PublicFoodCourt | null>(null);
  const [stalls, setStalls] = useState<FoodCourtStallMenu[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedStallId, setSelectedStallId] = useState<string>('all');
  const [vegOnly, setVegOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [activeSelection, setActiveSelection] = useState<{
    item: MenuItem;
    stall: FoodCourtStallMenu;
  } | null>(null);

  useEffect(() => {
    if (typeof table === 'string' && table.trim()) {
      setTableNo(table.trim());
    }
  }, [setTableNo, table]);

  const loadMenu = useCallback(
    async (isRefresh = false) => {
      if (!Number.isInteger(numericFcId) || numericFcId <= 0) {
        setError('Invalid food court ID.');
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
        const [fcRes, menuRes] = await Promise.all([
          foodCourtApi.getFoodCourt(numericFcId, cleanTable || undefined),
          foodCourtApi.getMenu(numericFcId),
        ]);
        setFoodCourt(fcRes.food_court ?? menuRes.food_court);
        setStalls(menuRes.stalls ?? []);
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load food court menu.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [numericFcId, table, tableNo],
  );

  useEffect(() => {
    void loadMenu(false);
  }, [loadMenu]);

  const defaultCurrency = stalls[0]?.currency ?? 'INR';

  const cartScope = useMemo<CartScope | null>(() => {
    if (!foodCourt) return null;
    return {
      type: 'foodcourt',
      id: foodCourt.food_court_id,
      name: foodCourt.name,
      routePrefix: 'fc',
      currency: defaultCurrency,
    };
  }, [defaultCurrency, foodCourt]);

  const qtyByItemKey = useMemo(() => {
    const map: Record<number, number> = {};
    for (const entry of cartItems) {
      map[entry.itemId] = (map[entry.itemId] ?? 0) + entry.quantity;
    }
    return map;
  }, [cartItems]);

  const handleAddToCart = (cartItem: Omit<CartItem, 'key'>, stallOpen: boolean) => {
    if (!cartScope) return;
    if (!stallOpen) {
      Alert.alert('Stall Closed', `${cartItem.cafeName} is currently closed.`);
      return;
    }
    if (hasConflictWithScope(cartScope)) {
      Alert.alert(
        'Replace Existing Cart?',
        'Your cart currently holds items from a standalone cafe or another food court. Clear it and start ordering here?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Replace Cart',
            style: 'destructive',
            onPress: () => {
              addItem(cartScope, cartItem, true);
              setActiveSelection(null);
            },
          },
        ],
      );
      return;
    }
    addItem(cartScope, cartItem);
    setActiveSelection(null);
  };

  const filteredStalls = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return stalls
      .filter(
        (stall) =>
          selectedStallId === 'all' || String(stall.cafe_id) === selectedStallId,
      )
      .map((stall) => {
        const categories = (stall.categories ?? [])
          .map((cat) => {
            const items = (cat.items ?? []).filter((item) => {
              if (vegOnly && !item.is_veg) return false;
              if (!needle) return true;
              return (
                item.name.toLowerCase().includes(needle) ||
                (item.description ?? '').toLowerCase().includes(needle) ||
                stall.name.toLowerCase().includes(needle)
              );
            });
            return { ...cat, items };
          })
          .filter((cat) => cat.items.length > 0);
        return { ...stall, categories };
      })
      .filter((stall) => stall.categories.length > 0);
  }, [search, selectedStallId, stalls, vegOnly]);

  if (loading && !foodCourt) {
    return (
      <ScreenContainer edges={['top', 'left', 'right']}>
        <HeaderBar title="Food Court" showBack />
        <LoadingState
          message="Loading stalls and menus…"
          serverWaking={serverWaking}
        />
      </ScreenContainer>
    );
  }

  if (error && !foodCourt) {
    return (
      <ScreenContainer scroll edges={['top', 'left', 'right']}>
        <HeaderBar title="Food Court" showBack />
        <ErrorState
          title="Food Court Unavailable"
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
          title={foodCourt?.name || 'Food Court'}
          subtitle={foodCourt?.address || 'Order from multiple stalls in one cart'}
          showBack
          rightSlot={
            <Button
              title="Ready TV"
              size="sm"
              variant="outline"
              onPress={() =>
                router.push({
                  pathname: '/foodcourt/[foodCourtId]/display',
                  params: { foodCourtId: String(numericFcId) },
                })
              }
            />
          }
        />

        <ColdStartBanner visible={serverWaking} />

        {foodCourt ? (
          <Card>
            <View style={styles.topRow}>
              <Badge
                label={`${stalls.filter((s) => s.is_open).length} of ${stalls.length} Stalls Open`}
                tone="accent"
                dot
              />
            </View>

            {foodCourt.table_valid === false ? (
              <View
                style={[
                  styles.warningBanner,
                  { backgroundColor: theme.dangerSoft },
                ]}>
                <Text style={[styles.warningText, { color: theme.danger }]}>
                  {foodCourt.table_message || 'This table is currently disabled.'}
                </Text>
              </View>
            ) : null}

            <TextField
              label="Table Number (Optional)"
              value={tableNo}
              onChangeText={setTableNo}
              placeholder="e.g. A4 or Self-Pickup"
            />
          </Card>
        ) : null}

        <View style={styles.filterControls}>
          <View style={styles.flex}>
            <TextField
              value={search}
              onChangeText={setSearch}
              placeholder="Search dishes or stalls…"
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
            <View style={[styles.vegDot, { backgroundColor: '#15803D' }]} />
            <Text
              style={[
                styles.vegLabel,
                { color: vegOnly ? theme.success : theme.textSecondary },
              ]}>
              Veg
            </Text>
          </Pressable>
        </View>

        {stalls.length > 0 ? (
          <ChipSelector
            value={selectedStallId}
            onChange={setSelectedStallId}
            options={[
              { value: 'all', label: 'All Stalls' },
              ...stalls.map((stall) => ({
                value: String(stall.cafe_id),
                label: stall.is_open ? stall.name : `${stall.name} (Closed)`,
              })),
            ]}
          />
        ) : null}

        {filteredStalls.length === 0 ? (
          <EmptyState
            icon="storefront-outline"
            title="No stall items match"
            description="Try selecting another stall or clearing filters."
          />
        ) : (
          filteredStalls.map((stall) => (
            <View key={stall.cafe_id} style={styles.stallSection}>
              <View style={styles.stallHeader}>
                <View style={styles.flex}>
                  <Text style={[styles.stallTitle, { color: theme.text }]}>
                    {stall.name}
                  </Text>
                  {stall.cuisine ? (
                    <Text
                      style={[
                        styles.stallCuisine,
                        { color: theme.textSecondary },
                      ]}>
                      {stall.cuisine}
                    </Text>
                  ) : null}
                </View>
                <Badge
                  label={stall.is_open ? 'Open' : 'Closed'}
                  tone={stall.is_open ? 'success' : 'danger'}
                  dot
                />
              </View>

              {stall.categories.map((cat) => (
                <View key={cat.category_id} style={styles.categoryGroup}>
                  <Text
                    style={[
                      styles.categoryTitle,
                      { color: theme.textSecondary },
                    ]}>
                    {cat.name}
                  </Text>
                  {cat.items.map((item) => (
                    <MenuItemRow
                      key={item.item_id}
                      item={item}
                      currency={stall.currency}
                      cartQuantity={qtyByItemKey[item.item_id] ?? 0}
                      disabledReason={stall.is_open ? null : 'Closed'}
                      onSelect={(chosen) =>
                        setActiveSelection({ item: chosen, stall })
                      }
                      onQuickAdd={(chosen) =>
                        handleAddToCart(
                          {
                            cafeId: chosen.cafe_id,
                            cafeName: stall.name,
                            itemId: chosen.item_id,
                            itemName: chosen.name,
                            variantId: null,
                            variantLabel: null,
                            unitPrice: chosen.base_price,
                            addons: [],
                            addonsTotal: 0,
                            quantity: 1,
                            notes: null,
                            isVeg: chosen.is_veg,
                          },
                          stall.is_open,
                        )
                      }
                    />
                  ))}
                </View>
              ))}
            </View>
          ))
        )}
      </ScrollView>

      <CartFloatingBar
        onPress={() =>
          router.push({
            pathname: '/foodcourt/[foodCourtId]/checkout',
            params: { foodCourtId: String(numericFcId) },
          })
        }
      />

      <CustomizeItemModal
        visible={Boolean(activeSelection)}
        item={activeSelection?.item ?? null}
        cafeName={activeSelection?.stall.name || 'Stall'}
        currency={activeSelection?.stall.currency || defaultCurrency}
        outletClosed={!activeSelection?.stall.is_open}
        onClose={() => setActiveSelection(null)}
        onConfirmAdd={(built) =>
          handleAddToCart(built, Boolean(activeSelection?.stall.is_open))
        }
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
  topRow: {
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
  stallSection: {
    gap: Spacing.md,
    paddingTop: Spacing.xs,
  },
  stallHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  stallTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  stallCuisine: {
    fontSize: 12,
    fontWeight: '600',
  },
  categoryGroup: {
    gap: Spacing.sm + 2,
  },
  categoryTitle: {
    fontSize: 14,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
});
