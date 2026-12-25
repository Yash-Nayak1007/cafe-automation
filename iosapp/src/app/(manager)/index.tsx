import React, { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, managerApi } from '@/api';
import {
  Badge,
  Button,
  Card,
  ColdStartBanner,
  EmptyState,
  ErrorState,
  LoadingState,
  OrderDetailModal,
  RoleHeader,
  ScreenContainer,
} from '@/components';
import {
  formatCurrency,
  formatTime,
  ORDER_STATUS_META,
} from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useNewOrderAlerts } from '@/hooks/useNewOrderAlerts';
import { usePolling } from '@/hooks/usePolling';
import { useTheme } from '@/hooks/useTheme';
import type { Order, ShiftSummaryResponse } from '@/types/api';

export default function ManagerDashboardScreen() {
  const theme = useTheme();
  const { cafe, serverWaking } = useAuth();
  const currency = cafe?.currency ?? 'INR';

  const [summary, setSummary] = useState<ShiftSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [loadingOrderId, setLoadingOrderId] = useState<number | null>(null);
  const [restockKey, setRestockKey] = useState<string | null>(null);

  const { processOrders } = useNewOrderAlerts({
    targetRoute: '/(manager)/orders',
    shouldNotifyOrder: (order) => order.status === 'pending',
    haptics: false,
  });

  const loadSummary = useCallback(async () => {
    try {
      const res = await managerApi.getShiftSummary();
      setSummary(res);
      setError(null);
      processOrders(res.open_tickets?.orders ?? []);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load shift summary',
      );
    } finally {
      setLoading(false);
    }
  }, [processOrders]);

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(
    loadSummary,
    10_000,
    { enabled: true, immediate: true },
  );

  const openOrderDetail = async (orderId: number) => {
    setLoadingOrderId(orderId);
    try {
      const res = await managerApi.getOrder(orderId);
      setSelectedOrder(res.order);
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof ApiClientError
          ? err.message
          : 'Could not load order details',
      );
    } finally {
      setLoadingOrderId(null);
    }
  };

  const handleRestockItem = async (itemId: number) => {
    setRestockKey(`item-${itemId}`);
    try {
      await managerApi.toggleMenuItemAvailability(itemId, true);
      await loadSummary();
    } catch (err) {
      Alert.alert(
        'Restock Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Unable to mark item in stock',
      );
    } finally {
      setRestockKey(null);
    }
  };

  const handleRestockAddon = async (addonId: number) => {
    setRestockKey(`addon-${addonId}`);
    try {
      await managerApi.toggleAddonAvailability(addonId, true);
      await loadSummary();
    } catch (err) {
      Alert.alert(
        'Restock Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Unable to mark add-on in stock',
      );
    } finally {
      setRestockKey(null);
    }
  };

  if (loading && !summary) {
    return (
      <ScreenContainer edges={['top', 'left', 'right']}>
        <RoleHeader portal="manager" />
        <LoadingState message="Loading shift summary…" serverWaking={serverWaking} />
      </ScreenContainer>
    );
  }

  if (error && !summary) {
    return (
      <ScreenContainer edges={['top', 'left', 'right']} scroll>
        <RoleHeader portal="manager" />
        <ErrorState
          title="Shift Summary Unavailable"
          message={error}
          onRetry={() => void refreshNow()}
        />
      </ScreenContainer>
    );
  }

  const openTickets = summary?.open_tickets ?? {
    total: 0,
    pending: 0,
    preparing: 0,
    ready: 0,
    orders: [],
  };
  const unpaid = summary?.unpaid_bills ?? {
    count: 0,
    total_amount: 0,
    orders: [],
  };
  const today = summary?.today ?? {
    completed_count: 0,
    cancelled_count: 0,
    revenue: 0,
  };
  const outOfStock = summary?.out_of_stock ?? {
    items_count: 0,
    addons_count: 0,
    items: [],
    addons: [],
  };

  return (
    <ScreenContainer
      edges={['top', 'left', 'right']}
      scroll
      refreshing={isRefreshing}
      onRefresh={() => void refreshNow()}>
      <RoleHeader portal="manager" />
      <ColdStartBanner visible={serverWaking} />

      <View style={styles.sectionHeader}>
        <View>
          <Text style={[styles.screenTitle, { color: theme.text }]}>
            Shift Summary
          </Text>
          <Text style={[styles.screenSub, { color: theme.textSecondary }]}>
            {lastUpdated
              ? `Synced ${formatTime(lastUpdated.toISOString())} • Pull to refresh`
              : 'Live floor overview'}
          </Text>
        </View>
        <Button
          title="Sync"
          variant="outline"
          size="sm"
          loading={isRefreshing}
          onPress={() => void refreshNow()}
          leftIcon={<Ionicons name="refresh-outline" size={16} color={theme.text} />}
        />
      </View>

      {/* 2x2 KPI Grid */}
      <View style={styles.kpiGrid}>
        <KpiCard
          label="Open Tickets"
          value={String(openTickets.total)}
          sub={`${openTickets.pending} pending • ${openTickets.preparing} prep • ${openTickets.ready} ready`}
          icon="receipt-outline"
          toneColor={theme.primary}
        />
        <KpiCard
          label="Unpaid Bills"
          value={formatCurrency(unpaid.total_amount, currency)}
          sub={`${unpaid.count} unsettled order(s)`}
          icon="wallet-outline"
          toneColor={theme.warning}
        />
        <KpiCard
          label="Today's Revenue"
          value={formatCurrency(today.revenue, currency)}
          sub={`${today.completed_count} served • ${today.cancelled_count} cancelled`}
          icon="cash-outline"
          toneColor={theme.success}
        />
        <KpiCard
          label="Out of Stock"
          value={String(outOfStock.items_count + outOfStock.addons_count)}
          sub={`${outOfStock.items_count} item(s) • ${outOfStock.addons_count} add-on(s)`}
          icon="alert-circle-outline"
          toneColor={theme.danger}
        />
      </View>

      {/* Open Tickets */}
      <Card>
        <Text style={[styles.cardTitle, { color: theme.text }]}>
          Open Tickets ({openTickets.total})
        </Text>
        {openTickets.orders.length === 0 ? (
          <EmptyState
            icon="checkmark-done-outline"
            title="All caught up"
            description="No open tickets right now."
          />
        ) : (
          <View style={styles.listGap}>
            {openTickets.orders.map((ord) => {
              const meta = ORDER_STATUS_META[ord.status];
              return (
                <Pressable
                  key={ord.order_id}
                  disabled={loadingOrderId === ord.order_id}
                  onPress={() => void openOrderDetail(ord.order_id)}
                  style={({ pressed }) => [
                    styles.orderRow,
                    {
                      backgroundColor: pressed
                        ? theme.surfacePressed
                        : theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}>
                  <View style={styles.orderRowLeft}>
                    <View style={styles.orderRowTop}>
                      <Text style={[styles.orderRowId, { color: theme.text }]}>
                        #{ord.order_id}
                      </Text>
                      <Badge label={meta.label} tone={meta.tone} dot />
                    </View>
                    <Text style={[styles.orderRowSub, { color: theme.textSecondary }]}>
                      {ord.table_no ? `Table ${ord.table_no}` : 'Counter'} •{' '}
                      {ord.customer_name || 'Guest'} • {formatTime(ord.created_at)}
                    </Text>
                  </View>
                  <Text style={[styles.orderRowAmt, { color: theme.text }]}>
                    {formatCurrency(ord.total, currency)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </Card>

      {/* Unpaid Bills */}
      <Card>
        <Text style={[styles.cardTitle, { color: theme.text }]}>
          Unpaid Bills ({unpaid.count})
        </Text>
        {unpaid.orders.length === 0 ? (
          <EmptyState
            icon="card-outline"
            title="No unpaid bills"
            description="All active orders have been settled."
          />
        ) : (
          <View style={styles.listGap}>
            {unpaid.orders.map((ord) => (
              <Pressable
                key={ord.order_id}
                disabled={loadingOrderId === ord.order_id}
                onPress={() => void openOrderDetail(ord.order_id)}
                style={({ pressed }) => [
                  styles.orderRow,
                  {
                    backgroundColor: pressed
                      ? theme.surfacePressed
                      : theme.surfaceElevated,
                    borderColor: theme.border,
                  },
                ]}>
                <View style={styles.orderRowLeft}>
                  <View style={styles.orderRowTop}>
                    <Text style={[styles.orderRowId, { color: theme.text }]}>
                      #{ord.order_id}
                    </Text>
                    <Badge label={ord.payment_status} tone="warning" />
                  </View>
                  <Text style={[styles.orderRowSub, { color: theme.textSecondary }]}>
                    {ord.table_no ? `Table ${ord.table_no}` : 'Counter'} •{' '}
                    {ord.customer_phone || ord.customer_name || 'Guest'}
                  </Text>
                </View>
                <Text style={[styles.orderRowAmt, { color: theme.primary }]}>
                  {formatCurrency(ord.total, currency)}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </Card>

      {/* Out of Stock Alerts */}
      {outOfStock.items.length > 0 || outOfStock.addons.length > 0 ? (
        <Card>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            Out-of-Stock Alerts
          </Text>
          <View style={styles.listGap}>
            {outOfStock.items.map((item) => (
              <View
                key={`item-${item.item_id}`}
                style={[
                  styles.stockRow,
                  { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
                ]}>
                <View style={styles.stockInfo}>
                  <Text style={[styles.stockName, { color: theme.text }]}>
                    {item.name}
                  </Text>
                  <Text style={[styles.stockKind, { color: theme.danger }]}>
                    Menu Item
                  </Text>
                </View>
                <Button
                  title="Restock"
                  size="sm"
                  variant="secondary"
                  loading={restockKey === `item-${item.item_id}`}
                  onPress={() => void handleRestockItem(item.item_id)}
                />
              </View>
            ))}
            {outOfStock.addons.map((addon) => (
              <View
                key={`addon-${addon.addon_id}`}
                style={[
                  styles.stockRow,
                  { backgroundColor: theme.warningSoft, borderColor: theme.warning },
                ]}>
                <View style={styles.stockInfo}>
                  <Text style={[styles.stockName, { color: theme.text }]}>
                    {addon.name}
                  </Text>
                  <Text style={[styles.stockKind, { color: theme.warning }]}>
                    Add-on
                  </Text>
                </View>
                <Button
                  title="Restock"
                  size="sm"
                  variant="secondary"
                  loading={restockKey === `addon-${addon.addon_id}`}
                  onPress={() => void handleRestockAddon(addon.addon_id)}
                />
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <OrderDetailModal
        order={selectedOrder}
        apiPrefix="/manager"
        currency={currency}
        onClose={() => setSelectedOrder(null)}
        onOrderUpdated={(updated) => {
          setSelectedOrder(updated);
          void loadSummary();
        }}
      />
    </ScreenContainer>
  );
}

function KpiCard({
  label,
  value,
  sub,
  icon,
  toneColor,
}: {
  label: string;
  value: string;
  sub: string;
  icon: keyof typeof Ionicons.glyphMap;
  toneColor: string;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.kpiCard,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}>
      <View style={styles.kpiTop}>
        <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>{label}</Text>
        <Ionicons name={icon} size={18} color={toneColor} />
      </View>
      <Text style={[styles.kpiValue, { color: theme.text }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.kpiSub, { color: theme.textSecondary }]} numberOfLines={2}>
        {sub}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
  },
  screenSub: {
    fontSize: 12,
    marginTop: 2,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  kpiCard: {
    width: '47.5%',
    flexGrow: 1,
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 6,
  },
  kpiTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  kpiValue: {
    fontSize: 20,
    fontWeight: '900',
  },
  kpiSub: {
    fontSize: 11,
    lineHeight: 15,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  listGap: {
    gap: Spacing.sm,
  },
  orderRow: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  orderRowLeft: {
    flex: 1,
    gap: 4,
  },
  orderRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  orderRowId: {
    fontSize: 15,
    fontWeight: '800',
  },
  orderRowSub: {
    fontSize: 12,
  },
  orderRowAmt: {
    fontSize: 15,
    fontWeight: '800',
  },
  stockRow: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  stockInfo: {
    flex: 1,
    gap: 2,
  },
  stockName: {
    fontSize: 14,
    fontWeight: '800',
  },
  stockKind: {
    fontSize: 12,
    fontWeight: '600',
  },
});
