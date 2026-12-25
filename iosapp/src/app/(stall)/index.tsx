import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, stallApi } from '@/api';
import {
  Badge,
  Button,
  ChipSelector,
  ColdStartBanner,
  EmptyState,
  ErrorState,
  LoadingState,
  OrderTicketCard,
  RoleHeader,
  ScreenContainer,
  StallPickupPanel,
} from '@/components';
import { formatCurrency, formatTime } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useNewOrderAlerts } from '@/hooks/useNewOrderAlerts';
import { usePolling } from '@/hooks/usePolling';
import { useTheme } from '@/hooks/useTheme';
import type { Order, OrderStatus, StallQueueResponse, StallTodayResponse } from '@/types/api';

type StallViewMode = 'orders' | 'verify';
type StallFilter = 'all' | 'pending' | 'preparing' | 'ready';

export default function StallConsoleScreen() {
  const theme = useTheme();
  const { user, cafe, serverWaking, updateCafe } = useAuth();

  const canManageOpen = user?.role === 'owner' || user?.role === 'manager';
  const currency = cafe?.currency ?? 'INR';

  const [mode, setMode] = useState<StallViewMode>('orders');
  const [statusFilter, setStatusFilter] = useState<StallFilter>('all');
  const [selectedToken, setSelectedToken] = useState('');

  const [queue, setQueue] = useState<StallQueueResponse>({
    pending: [],
    preparing: [],
    ready: [],
    prioritise_paid_orders: true,
  });
  const [todaySummary, setTodaySummary] = useState<StallTodayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [togglingOpen, setTogglingOpen] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const { newOrderIds, processOrders } = useNewOrderAlerts({
    targetRoute: '/(stall)',
    shouldNotifyOrder: (order) => order.status === 'pending',
  });

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const fetchStallData = useCallback(async () => {
    try {
      const [qRes, todayRes] = await Promise.all([
        stallApi.getOrdersQueue(),
        stallApi.getToday().catch(() => null),
      ]);
      setQueue({
        pending: qRes.pending ?? [],
        preparing: qRes.preparing ?? [],
        ready: qRes.ready ?? [],
        prioritise_paid_orders: qRes.prioritise_paid_orders !== false,
      });
      if (todayRes) {
        setTodaySummary(todayRes);
      }
      setError(null);

      processOrders([
        ...(qRes.pending ?? []),
        ...(qRes.preparing ?? []),
        ...(qRes.ready ?? []),
      ]);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load stall orders',
      );
    } finally {
      setLoading(false);
    }
  }, [processOrders]);

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(
    fetchStallData,
    5_000,
    { enabled: autoRefresh, immediate: true },
  );

  const handleToggleStallOpen = async () => {
    if (!canManageOpen || !cafe) return;
    setTogglingOpen(true);
    try {
      const res = await stallApi.updateCafe({ is_open: !cafe.is_open });
      await updateCafe(res.cafe);
    } catch (err) {
      Alert.alert(
        'Update Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Could not update stall status',
      );
    } finally {
      setTogglingOpen(false);
    }
  };

  const handleAdvanceOrder = async (order: Order, nextStatus: OrderStatus) => {
    setBusyOrderId(order.order_id);
    try {
      await stallApi.updateOrderStatus(order.order_id, nextStatus);
      await fetchStallData();
    } catch (err) {
      Alert.alert(
        'Status Update Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Could not update order status',
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleCancelOrder = (order: Order) => {
    const label = order.token_label || `#${order.order_id}`;
    Alert.alert(
      `Cancel ${label}?`,
      'This will cancel the order and notify the customer.',
      [
        { text: 'Keep Order', style: 'cancel' },
        {
          text: 'Cancel Order',
          style: 'destructive',
          onPress: () => {
            setBusyOrderId(order.order_id);
            void stallApi
              .cancelOrder(order.order_id)
              .then(() => fetchStallData())
              .catch((err) => {
                Alert.alert(
                  'Cancel Failed',
                  err instanceof ApiClientError
                    ? err.message
                    : 'Could not cancel order',
                );
              })
              .finally(() => setBusyOrderId(null));
          },
        },
      ],
    );
  };

  const handleOpenHandover = (order: Order) => {
    setSelectedToken(order.token_label || String(order.token_no ?? order.order_id));
    setMode('verify');
  };

  const allActive = useMemo(
    () => [...queue.pending, ...queue.preparing, ...queue.ready],
    [queue],
  );

  const visibleOrders = useMemo(() => {
    switch (statusFilter) {
      case 'pending':
        return queue.pending;
      case 'preparing':
        return queue.preparing;
      case 'ready':
        return queue.ready;
      default:
        return allActive;
    }
  }, [allActive, queue.pending, queue.preparing, queue.ready, statusFilter]);

  const topHeader = (
    <View style={styles.headerBlock}>
      <RoleHeader portal="stall" />
      <ColdStartBanner visible={serverWaking} />

      {/* Today Snapshot & Quick Controls */}
      <View
        style={[
          styles.stripCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}>
        <View style={styles.stripTop}>
          <View style={styles.todayStats}>
            <Text style={[styles.todayLabel, { color: theme.textMuted }]}>
              TODAY
            </Text>
            <Text style={[styles.todayValue, { color: theme.text }]}>
              {todaySummary
                ? `${todaySummary.summary.order_count} orders • ${formatCurrency(todaySummary.summary.total_sales, currency)}`
                : `${allActive.length} active orders`}
            </Text>
            {todaySummary && todaySummary.summary.counter_pending_sales > 0 ? (
              <Text style={[styles.pendingCounter, { color: theme.warning }]}>
                Counter pending:{' '}
                {formatCurrency(todaySummary.summary.counter_pending_sales, currency)}
              </Text>
            ) : null}
          </View>

          <View style={styles.stripActions}>
            {canManageOpen && cafe ? (
              <Button
                title={cafe.is_open ? 'Close Stall' : 'Open Stall'}
                variant={cafe.is_open ? 'outline' : 'primary'}
                size="sm"
                loading={togglingOpen}
                onPress={() => void handleToggleStallOpen()}
              />
            ) : null}
          </View>
        </View>

        <View style={styles.syncRow}>
          <Badge
            label={
              queue.prioritise_paid_orders
                ? 'Paid Orders Prioritised'
                : 'FIFO Queue'
            }
            tone={queue.prioritise_paid_orders ? 'success' : 'neutral'}
          />
          <View style={styles.syncBtns}>
            <Pressable
              onPress={() => setAutoRefresh((v) => !v)}
              style={[
                styles.miniBtn,
                { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}>
              <Ionicons
                name={autoRefresh ? 'pause' : 'play'}
                size={14}
                color={theme.text}
              />
              <Text style={[styles.miniBtnText, { color: theme.text }]}>
                {autoRefresh ? '5s Live' : 'Paused'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void refreshNow()}
              style={[
                styles.miniBtn,
                { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}>
              <Ionicons name="refresh" size={14} color={theme.text} />
              <Text style={[styles.miniBtnText, { color: theme.text }]}>
                {lastUpdated ? formatTime(lastUpdated.toISOString()) : 'Sync'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Primary Two-Tab Mode Switch on Single Screen */}
      <View
        style={[
          styles.modeSwitch,
          { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
        ]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: mode === 'orders' }}
          onPress={() => setMode('orders')}
          style={[
            styles.modeTab,
            mode === 'orders' && { backgroundColor: theme.primary },
          ]}>
          <Ionicons
            name="flame-outline"
            size={18}
            color={mode === 'orders' ? theme.onPrimary : theme.textSecondary}
          />
          <Text
            style={[
              styles.modeText,
              { color: mode === 'orders' ? theme.onPrimary : theme.textSecondary },
            ]}>
            Orders ({allActive.length})
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: mode === 'verify' }}
          onPress={() => setMode('verify')}
          style={[
            styles.modeTab,
            mode === 'verify' && { backgroundColor: theme.primary },
          ]}>
          <Ionicons
            name="shield-checkmark-outline"
            size={18}
            color={mode === 'verify' ? theme.onPrimary : theme.textSecondary}
          />
          <Text
            style={[
              styles.modeText,
              { color: mode === 'verify' ? theme.onPrimary : theme.textSecondary },
            ]}>
            Verify Pickup ({queue.ready.length})
          </Text>
        </Pressable>
      </View>

      {mode === 'orders' ? (
        <ChipSelector
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: `All (${allActive.length})` },
            { value: 'pending', label: `New (${queue.pending.length})` },
            { value: 'preparing', label: `Preparing (${queue.preparing.length})` },
            { value: 'ready', label: `Ready (${queue.ready.length})` },
          ]}
        />
      ) : null}
    </View>
  );

  if (loading && allActive.length === 0) {
    return (
      <ScreenContainer
        edges={['top', 'left', 'right', 'bottom']}
        contentContainerStyle={{ paddingHorizontal: 0, paddingVertical: 0 }}>
        <View style={styles.padTop}>{topHeader}</View>
        <LoadingState message="Loading stall queue…" serverWaking={serverWaking} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      edges={['top', 'left', 'right', 'bottom']}
      contentContainerStyle={{ paddingHorizontal: 0, paddingVertical: 0 }}>
      {mode === 'orders' ? (
        <FlatList
          data={error && allActive.length === 0 ? [] : visibleOrders}
          keyExtractor={(item) => String(item.order_id)}
          ListHeaderComponent={topHeader}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => void refreshNow()}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
          ListEmptyComponent={
            error && allActive.length === 0 ? (
              <ErrorState
                title="Stall Orders Unavailable"
                message={error}
                onRetry={() => void refreshNow()}
              />
            ) : (
              <EmptyState
                icon="storefront-outline"
                title={
                  statusFilter === 'all'
                    ? 'No active stall orders'
                    : `No ${statusFilter} orders`
                }
                description="Customer orders from your stall QR or food court menu appear here automatically."
              />
            )
          }
          renderItem={({ item }) => (
            <OrderTicketCard
              order={item}
              currency={currency}
              mode="stall"
              nowMs={nowMs}
              isNew={newOrderIds.includes(item.order_id)}
              busy={busyOrderId === item.order_id}
              onAdvanceStatus={(ord, next) => void handleAdvanceOrder(ord, next)}
              onCancelOrder={handleCancelOrder}
              onOpenHandover={handleOpenHandover}
            />
          )}
        />
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => void refreshNow()}
                tintColor={theme.primary}
                colors={[theme.primary]}
              />
            }>
            {topHeader}
            <StallPickupPanel
              readyOrders={queue.ready}
              currency={currency}
              selectedToken={selectedToken}
              onTokenChange={setSelectedToken}
              onHandoverCompleted={async () => {
                await fetchStallData();
                setMode('orders');
              }}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  padTop: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  listContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xxl,
    gap: Spacing.md,
  },
  headerBlock: {
    gap: Spacing.md,
    marginBottom: Spacing.xs,
  },
  stripCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.sm + 2,
  },
  stripTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  todayStats: {
    flex: 1,
    gap: 2,
  },
  todayLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  todayValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  pendingCounter: {
    fontSize: 12,
    fontWeight: '700',
  },
  stripActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  syncBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs + 2,
  },
  miniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 5,
  },
  miniBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modeSwitch: {
    flexDirection: 'row',
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    minHeight: 46,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  modeText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
