import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, authApi, managerApi, ownerApi } from '@/api';
import {
  Badge,
  Button,
  CafeSettingsModal,
  Card,
  ChipSelector,
  ColdStartBanner,
  EmptyState,
  ErrorState,
  LoadingState,
  OrderDetailModal,
  RoleHeader,
  ScreenContainer,
  SwitchRow,
} from '@/components';
import {
  formatCurrency,
  formatDateTime,
  formatTime,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useNewOrderAlerts } from '@/hooks/useNewOrderAlerts';
import { usePolling } from '@/hooks/usePolling';
import { useTheme } from '@/hooks/useTheme';
import type { Announcement, Order, OrderStatus } from '@/types/api';

type MonitorFeedMode = 'queue' | 'all';

export default function OwnerMonitorScreen() {
  const theme = useTheme();
  const { cafe, serverWaking, updateCafe } = useAuth();
  const currency = cafe?.currency ?? 'INR';

  const [feedMode, setFeedMode] = useState<MonitorFeedMode>('queue');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('');
  const [liveQueue, setLiveQueue] = useState<Order[]>([]);
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingField, setTogglingField] = useState<'' | 'is_open' | 'priority'>(
    '',
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const { processOrders } = useNewOrderAlerts({
    targetRoute: '/(owner)/monitor',
    shouldNotifyOrder: (order) => order.status === 'pending',
    haptics: false,
  });

  const cafeRef = React.useRef(cafe);
  useEffect(() => {
    cafeRef.current = cafe;
  }, [cafe]);

  const fetchMonitorData = useCallback(async () => {
    try {
      const [queueRes, ordersRes, cafeRes, annRes] = await Promise.all([
        managerApi.getOrdersQueue({ limit: 50 }),
        ownerApi.listOrders({
          status: statusFilter,
          limit: 40,
          offset: 0,
        }),
        ownerApi.getCafe().catch(() => null),
        authApi.getAnnouncements().catch(() => null),
      ]);
      const queueOrders = queueRes.orders ?? [];
      setLiveQueue(queueOrders);
      processOrders(queueOrders);
      setAllOrders(ordersRes.orders ?? []);
      if (
        cafeRes?.cafe &&
        JSON.stringify(cafeRes.cafe) !== JSON.stringify(cafeRef.current)
      ) {
        await updateCafe(cafeRes.cafe);
      }
      if (annRes?.announcements) {
        setAnnouncements(annRes.announcements);
      }
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load remote monitoring feed',
      );
    } finally {
      setLoading(false);
    }
  }, [processOrders, statusFilter, updateCafe]);

  useEffect(() => {
    void fetchMonitorData();
  }, [fetchMonitorData]);

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(
    fetchMonitorData,
    8_000,
    { enabled: true, immediate: false },
  );

  const handleToggleCafeOpen = async (nextOpen: boolean) => {
    setTogglingField('is_open');
    try {
      const res = await ownerApi.updateCafe({ is_open: nextOpen });
      await updateCafe(res.cafe);
    } catch (err) {
      Alert.alert(
        'Update Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Unable to update cafe open status',
      );
    } finally {
      setTogglingField('');
    }
  };

  const handleTogglePrioritisePaid = async (nextVal: boolean) => {
    setTogglingField('priority');
    try {
      const res = await ownerApi.updateCafe({ prioritise_paid_orders: nextVal });
      await updateCafe(res.cafe);
    } catch (err) {
      Alert.alert(
        'Update Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Unable to update queue priority',
      );
    } finally {
      setTogglingField('');
    }
  };

  const visibleOrders = feedMode === 'queue' ? liveQueue : allOrders;

  if (loading && liveQueue.length === 0 && allOrders.length === 0) {
    return (
      <ScreenContainer edges={['top', 'left', 'right']}>
        <RoleHeader portal="owner" />
        <LoadingState
          message="Connecting to remote monitor…"
          serverWaking={serverWaking}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      edges={['top', 'left', 'right']}
      scroll
      refreshing={isRefreshing}
      onRefresh={() => void refreshNow()}>
      <RoleHeader portal="owner" />
      <ColdStartBanner visible={serverWaking} />

      <View style={styles.sectionHeader}>
        <View style={styles.headerCopy}>
          <Text style={[styles.screenTitle, { color: theme.text }]}>
            Remote Monitoring
          </Text>
          <Text style={[styles.screenSub, { color: theme.textSecondary }]}>
            {lastUpdated
              ? `Live 8s • Synced ${formatTime(lastUpdated.toISOString())}`
              : 'Real-time cafe controls & order feed'}
          </Text>
        </View>
        <Button
          title="Sync"
          variant="outline"
          size="sm"
          loading={isRefreshing}
          onPress={() => void refreshNow()}
          leftIcon={
            <Ionicons name="refresh-outline" size={16} color={theme.text} />
          }
        />
      </View>

      {/* Remote Cafe Controls */}
      <Card>
        <View style={styles.cardHeader}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            Remote Cafe Controls
          </Text>
          <Button
            title="Settings"
            size="sm"
            variant="secondary"
            onPress={() => setSettingsOpen(true)}
            leftIcon={
              <Ionicons name="settings-outline" size={15} color={theme.text} />
            }
          />
        </View>

        <SwitchRow
          label="Cafe Open for Customer Orders"
          description="Immediately opens or pauses QR menu ordering."
          value={cafe?.is_open !== false}
          disabled={togglingField === 'is_open'}
          onValueChange={(next) => void handleToggleCafeOpen(next)}
        />

        <SwitchRow
          label="Prioritise Paid Orders"
          description="Sorted ahead of Pay-at-Counter tickets in the queue."
          value={cafe?.prioritise_paid_orders !== false}
          disabled={togglingField === 'priority'}
          onValueChange={(next) => void handleTogglePrioritisePaid(next)}
        />
      </Card>

      {/* Platform Announcements */}
      {announcements.length > 0 ? (
        <Card>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            Platform Announcements ({announcements.length})
          </Text>
          <View style={styles.annList}>
            {announcements.map((ann) => {
              const tone =
                ann.severity === 'critical'
                  ? 'danger'
                  : ann.severity === 'warning'
                    ? 'warning'
                    : 'info';
              return (
                <View
                  key={ann.announcement_id}
                  style={[
                    styles.annCard,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}>
                  <View style={styles.annTop}>
                    <Text style={[styles.annTitle, { color: theme.text }]}>
                      {ann.title}
                    </Text>
                    <Badge label={ann.severity.toUpperCase()} tone={tone} />
                  </View>
                  <Text style={[styles.annMsg, { color: theme.textSecondary }]}>
                    {ann.message}
                  </Text>
                </View>
              );
            })}
          </View>
        </Card>
      ) : null}

      {/* Live Queue / Orders Feed */}
      <Card>
        <Text style={[styles.cardTitle, { color: theme.text }]}>
          Order Feed
        </Text>

        <ChipSelector
          value={feedMode}
          onChange={setFeedMode}
          options={[
            { value: 'queue', label: `Live Queue (${liveQueue.length})` },
            { value: 'all', label: `Recent Orders (${allOrders.length})` },
          ]}
        />

        {feedMode === 'all' ? (
          <ChipSelector
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: '', label: 'All' },
              { value: 'pending', label: 'Pending' },
              { value: 'preparing', label: 'Preparing' },
              { value: 'ready', label: 'Ready' },
              { value: 'served', label: 'Served' },
              { value: 'cancelled', label: 'Cancelled' },
            ]}
          />
        ) : null}

        {error && visibleOrders.length === 0 ? (
          <ErrorState
            title="Feed Unavailable"
            message={error}
            onRetry={() => void refreshNow()}
          />
        ) : visibleOrders.length === 0 ? (
          <EmptyState
            icon="pulse-outline"
            title={
              feedMode === 'queue'
                ? 'No active kitchen tickets'
                : 'No matching orders'
            }
            description="Orders placed by customers appear here automatically."
          />
        ) : (
          <View style={styles.orderList}>
            {visibleOrders.map((ord) => {
              const statusMeta = ORDER_STATUS_META[ord.status];
              const payMeta = PAYMENT_STATUS_META[ord.payment_status];
              return (
                <Pressable
                  key={ord.order_id}
                  onPress={() => setSelectedOrder(ord)}
                  style={({ pressed }) => [
                    styles.orderRow,
                    {
                      backgroundColor: pressed
                        ? theme.surfacePressed
                        : theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}>
                  <View style={styles.orderTop}>
                    <View style={styles.orderIdCluster}>
                      <Text style={[styles.orderId, { color: theme.text }]}>
                        #{ord.order_id}
                      </Text>
                      {ord.token_label ? (
                        <Badge label={ord.token_label} tone="neutral" />
                      ) : null}
                      <Badge
                        label={ord.table_no ? `Table ${ord.table_no}` : 'Counter'}
                        tone="neutral"
                      />
                    </View>
                    <Text style={[styles.orderTotal, { color: theme.text }]}>
                      {formatCurrency(ord.total, currency)}
                    </Text>
                  </View>

                  <Text style={[styles.orderSub, { color: theme.textSecondary }]}>
                    {ord.customer_name || 'Guest'} • {ord.items?.length ?? 0}{' '}
                    item(s) • {formatDateTime(ord.created_at)}
                  </Text>

                  <View style={styles.badgeRow}>
                    <Badge label={statusMeta.label} tone={statusMeta.tone} dot />
                    <Badge label={payMeta.label} tone={payMeta.tone} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </Card>

      <CafeSettingsModal
        visible={settingsOpen}
        cafe={cafe}
        onClose={() => setSettingsOpen(false)}
        onUpdated={async (nextCafe) => {
          await updateCafe(nextCafe);
        }}
      />

      <OrderDetailModal
        order={selectedOrder}
        apiPrefix="/owner"
        currency={currency}
        onClose={() => setSelectedOrder(null)}
        onOrderUpdated={(updated) => {
          setSelectedOrder(updated);
          void fetchMonitorData();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
  },
  screenSub: {
    fontSize: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  annList: {
    gap: Spacing.sm,
  },
  annCard: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 4,
  },
  annTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  annTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
  },
  annMsg: {
    fontSize: 13,
    lineHeight: 18,
  },
  orderList: {
    gap: Spacing.sm,
  },
  orderRow: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 6,
  },
  orderTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  orderIdCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  orderId: {
    fontSize: 15,
    fontWeight: '800',
  },
  orderTotal: {
    fontSize: 15,
    fontWeight: '800',
  },
  orderSub: {
    fontSize: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
});
