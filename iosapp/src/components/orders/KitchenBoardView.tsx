import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, createScopedOrdersApi, managerApi } from '@/api';
import { OrderTicketCard } from '@/components/orders/OrderTicketCard';
import { QuickStockModal } from '@/components/orders/QuickStockModal';
import { Button } from '@/components/ui/Button';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ColdStartBanner } from '@/components/ui/ColdStartBanner';
import { RoleHeader } from '@/components/ui/RoleHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { POLL_INTERVAL_MS } from '@/constants/config';
import { formatTime } from '@/constants/orders';
import type { AppPortal } from '@/constants/roles';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useNewOrderAlerts } from '@/hooks/useNewOrderAlerts';
import { usePolling } from '@/hooks/usePolling';
import { useTheme } from '@/hooks/useTheme';
import type { Order, OrderStatus } from '@/types/api';

type KitchenFilter = '' | 'pending' | 'preparing' | 'ready';

interface KitchenBoardViewProps {
  headerPortal: AppPortal;
}

export function KitchenBoardView({
  headerPortal,
}: KitchenBoardViewProps) {
  const theme = useTheme();
  const { user, cafe, serverWaking } = useAuth();

  const writeApi = useMemo(
    () => createScopedOrdersApi(user?.role === 'owner' ? '/owner' : '/manager'),
    [user?.role],
  );

  const [orders, setOrders] = useState<Order[]>([]);
  const [statusFilter, setStatusFilter] = useState<KitchenFilter>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [stockModalVisible, setStockModalVisible] = useState(false);

  const { newOrderIds, processOrders } = useNewOrderAlerts({
    targetRoute:
      headerPortal === 'manager' ? '/(manager)/kitchen' : '/(kitchen)',
  });

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const fetchQueue = useCallback(async () => {
    try {
      const res = await managerApi.getOrdersQueue({ limit: 100 });
      const incoming = res.orders ?? [];
      setOrders(incoming);
      setError(null);
      processOrders(incoming);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load kitchen queue',
      );
    } finally {
      setLoading(false);
    }
  }, [processOrders]);

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(
    fetchQueue,
    POLL_INTERVAL_MS,
    { enabled: autoRefresh, immediate: true },
  );

  const handleAdvanceStatus = async (order: Order, nextStatus: OrderStatus) => {
    setBusyOrderId(order.order_id);
    try {
      await writeApi.updateOrderStatus(order.order_id, nextStatus);
      await fetchQueue();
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
    Alert.alert(
      `Cancel Order #${order.order_id}?`,
      'This removes the ticket from the active kitchen queue.',
      [
        { text: 'Keep Ticket', style: 'cancel' },
        {
          text: 'Cancel Order',
          style: 'destructive',
          onPress: () => {
            setBusyOrderId(order.order_id);
            void writeApi
              .cancelOrder(order.order_id)
              .then(() => fetchQueue())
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

  const counts = useMemo(
    () => ({
      all: orders.length,
      pending: orders.filter((o) => o.status === 'pending').length,
      preparing: orders.filter((o) => o.status === 'preparing').length,
      ready: orders.filter((o) => o.status === 'ready').length,
    }),
    [orders],
  );

  const visibleOrders = useMemo(
    () =>
      statusFilter
        ? orders.filter((o) => o.status === statusFilter)
        : orders,
    [orders, statusFilter],
  );

  const headerComponent = (
    <View style={styles.headerBlock}>
      <RoleHeader portal={headerPortal} />
      <ColdStartBanner visible={serverWaking} />

      <View style={styles.toolbarRow}>
        <Button
          title="86 / Stock"
          variant="secondary"
          size="sm"
          onPress={() => setStockModalVisible(true)}
          leftIcon={<Ionicons name="ban-outline" size={16} color={theme.text} />}
        />
        <Button
          title={autoRefresh ? 'Live 6s' : 'Paused'}
          variant="outline"
          size="sm"
          onPress={() => setAutoRefresh((v) => !v)}
          leftIcon={
            <Ionicons
              name={autoRefresh ? 'pause-outline' : 'play-outline'}
              size={16}
              color={theme.text}
            />
          }
        />
        <Button
          title="Sync"
          variant="outline"
          size="sm"
          loading={isRefreshing && orders.length > 0}
          onPress={() => void refreshNow()}
          leftIcon={<Ionicons name="refresh-outline" size={16} color={theme.text} />}
        />
      </View>

      <ChipSelector
        value={statusFilter}
        onChange={setStatusFilter}
        options={[
          { value: '', label: `All (${counts.all})` },
          { value: 'pending', label: `Pending (${counts.pending})` },
          { value: 'preparing', label: `Preparing (${counts.preparing})` },
          { value: 'ready', label: `Ready (${counts.ready})` },
        ]}
      />

      {lastUpdated ? (
        <Text style={[styles.syncLabel, { color: theme.textMuted }]}>
          Last synced {formatTime(lastUpdated.toISOString())}
        </Text>
      ) : null}
    </View>
  );

  if (loading && orders.length === 0) {
    return (
      <View style={styles.flex}>
        <View style={styles.padTop}>{headerComponent}</View>
        <LoadingState message="Loading kitchen queue…" serverWaking={serverWaking} />
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      <FlatList
        data={error && orders.length === 0 ? [] : visibleOrders}
        keyExtractor={(item) => String(item.order_id)}
        ListHeaderComponent={headerComponent}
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
          error && orders.length === 0 ? (
            <ErrorState
              title="Kitchen Queue Unavailable"
              message={error}
              onRetry={() => void refreshNow()}
            />
          ) : (
            <EmptyState
              icon="restaurant-outline"
              title={
                statusFilter
                  ? `No ${statusFilter} tickets`
                  : 'No active kitchen tickets'
              }
              description={
                statusFilter
                  ? 'Switch filter tabs or pull down to sync.'
                  : 'Incoming customer orders will appear here automatically.'
              }
            />
          )
        }
        renderItem={({ item }) => (
          <OrderTicketCard
            order={item}
            currency={cafe?.currency ?? 'INR'}
            mode="kitchen"
            nowMs={nowMs}
            isNew={newOrderIds.includes(item.order_id)}
            busy={busyOrderId === item.order_id}
            onAdvanceStatus={(ord, next) => void handleAdvanceStatus(ord, next)}
            onCancelOrder={handleCancelOrder}
          />
        )}
      />

      <QuickStockModal
        visible={stockModalVisible}
        onClose={() => setStockModalVisible(false)}
      />
    </View>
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
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  syncLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
});
