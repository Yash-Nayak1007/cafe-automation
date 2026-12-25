import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, managerApi } from '@/api';
import {
  Badge,
  Button,
  Card,
  ChipSelector,
  ColdStartBanner,
  EmptyState,
  ErrorState,
  LoadingState,
  OrderDetailModal,
  RoleHeader,
  ScreenContainer,
  TextField,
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
import { useDebounce } from '@/hooks/useDebounce';
import { usePolling } from '@/hooks/usePolling';
import { useTheme } from '@/hooks/useTheme';
import type { Order, OrderStatus, PaymentStatus } from '@/types/api';

const PAGE_LIMIT = 20;

export default function ManagerOrdersScreen() {
  const theme = useTheme();
  const { cafe, serverWaking } = useAuth();
  const currency = cafe?.currency ?? 'INR';

  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(PAGE_LIMIT);

  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentStatus | ''>('');
  const [tableFilter, setTableFilter] = useState('');
  const [phoneFilter, setPhoneFilter] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [liveFeed, setLiveFeed] = useState(true);

  const debouncedTable = useDebounce(tableFilter, 350);
  const debouncedPhone = useDebounce(phoneFilter, 350);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await managerApi.listOrders({
        status: statusFilter,
        payment_status: paymentFilter,
        table_no: debouncedTable,
        customer_phone: debouncedPhone,
        limit,
        offset: 0,
      });
      setOrders(res.orders ?? []);
      setTotal(res.total ?? 0);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to load orders',
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter, paymentFilter, debouncedTable, debouncedPhone, limit]);

  useEffect(() => {
    setLoading(true);
    void fetchOrders();
  }, [fetchOrders]);

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(
    fetchOrders,
    8_000,
    { enabled: liveFeed, immediate: false },
  );

  const activeFilterCount =
    (statusFilter ? 1 : 0) +
    (paymentFilter ? 1 : 0) +
    (tableFilter.trim() ? 1 : 0) +
    (phoneFilter.trim() ? 1 : 0);

  const clearAllFilters = () => {
    setStatusFilter('');
    setPaymentFilter('');
    setTableFilter('');
    setPhoneFilter('');
    setLimit(PAGE_LIMIT);
  };

  const listHeader = (
    <View style={styles.headerBlock}>
      <RoleHeader portal="manager" />
      <ColdStartBanner visible={serverWaking} />

      <View style={styles.titleRow}>
        <View>
          <Text style={[styles.screenTitle, { color: theme.text }]}>Orders</Text>
          <Text style={[styles.screenSub, { color: theme.textSecondary }]}>
            {total} matching order(s)
            {liveFeed && lastUpdated
              ? ` • Synced ${formatTime(lastUpdated.toISOString())}`
              : ''}
          </Text>
        </View>
      </View>

      <View style={styles.toolbarRow}>
        <Button
          title={
            activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'
          }
          variant={filtersOpen || activeFilterCount > 0 ? 'primary' : 'outline'}
          size="sm"
          onPress={() => setFiltersOpen((v) => !v)}
          leftIcon={
            <Ionicons
              name="options-outline"
              size={16}
              color={
                filtersOpen || activeFilterCount > 0
                  ? theme.onPrimary
                  : theme.text
              }
            />
          }
        />
        <Button
          title={liveFeed ? 'Live 8s' : 'Live Off'}
          variant="outline"
          size="sm"
          onPress={() => setLiveFeed((v) => !v)}
          leftIcon={
            <Ionicons
              name={liveFeed ? 'pause-outline' : 'play-outline'}
              size={16}
              color={theme.text}
            />
          }
        />
        <Button
          title="Refresh"
          variant="outline"
          size="sm"
          loading={isRefreshing}
          onPress={() => void refreshNow()}
          leftIcon={<Ionicons name="refresh-outline" size={16} color={theme.text} />}
        />
      </View>

      <ChipSelector
        value={statusFilter}
        onChange={(next) => {
          setLimit(PAGE_LIMIT);
          setStatusFilter(next);
        }}
        options={[
          { value: '', label: 'All' },
          { value: 'pending', label: 'Pending' },
          { value: 'preparing', label: 'Preparing' },
          { value: 'ready', label: 'Ready' },
          { value: 'served', label: 'Served' },
          { value: 'cancelled', label: 'Cancelled' },
        ]}
      />

      {filtersOpen ? (
        <Card>
          <Text style={[styles.filterHeading, { color: theme.textSecondary }]}>
            Payment Status
          </Text>
          <ChipSelector
            value={paymentFilter}
            onChange={(next) => {
              setLimit(PAGE_LIMIT);
              setPaymentFilter(next);
            }}
            options={[
              { value: '', label: 'All Payments' },
              { value: 'pending', label: 'Unpaid' },
              { value: 'paid', label: 'Paid' },
              { value: 'failed', label: 'Failed' },
            ]}
          />
          <TextField
            label="Table Number"
            value={tableFilter}
            onChangeText={(t) => {
              setLimit(PAGE_LIMIT);
              setTableFilter(t);
            }}
            placeholder="Exact table # (e.g. 5)"
          />
          <TextField
            label="Customer Phone"
            value={phoneFilter}
            onChangeText={(t) => {
              setLimit(PAGE_LIMIT);
              setPhoneFilter(t);
            }}
            keyboardType="phone-pad"
            placeholder="Exact phone number"
          />
          {activeFilterCount > 0 ? (
            <Button
              title="Clear Filters"
              variant="ghost"
              size="sm"
              onPress={clearAllFilters}
            />
          ) : null}
        </Card>
      ) : null}
    </View>
  );

  if (loading && orders.length === 0) {
    return (
      <ScreenContainer
        edges={['top', 'left', 'right']}
        contentContainerStyle={{ paddingHorizontal: 0, paddingVertical: 0 }}>
        <View style={styles.padTop}>{listHeader}</View>
        <LoadingState message="Loading orders…" serverWaking={serverWaking} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      edges={['top', 'left', 'right']}
      contentContainerStyle={{ paddingHorizontal: 0, paddingVertical: 0 }}>
      <FlatList
        data={error && orders.length === 0 ? [] : orders}
        keyExtractor={(item) => String(item.order_id)}
        ListHeaderComponent={listHeader}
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
              title="Could Not Load Orders"
              message={error}
              onRetry={() => void refreshNow()}
            />
          ) : (
            <EmptyState
              icon="receipt-outline"
              title="No orders found"
              description="Try clearing or adjusting your status, payment, table, or phone filters."
              actionLabel={activeFilterCount > 0 ? 'Clear Filters' : undefined}
              onAction={activeFilterCount > 0 ? clearAllFilters : undefined}
            />
          )
        }
        ListFooterComponent={
          orders.length > 0 && orders.length < total ? (
            <Button
              title={`Load More (${orders.length} of ${total})`}
              variant="outline"
              onPress={() => setLimit((prev) => Math.min(100, prev + PAGE_LIMIT))}
              fullWidth
            />
          ) : undefined
        }
        renderItem={({ item }) => {
          const statusMeta = ORDER_STATUS_META[item.status];
          const payMeta = PAYMENT_STATUS_META[item.payment_status];
          return (
            <Pressable
              onPress={() => setSelectedOrder(item)}
              style={({ pressed }) => [
                styles.orderCard,
                {
                  backgroundColor: pressed
                    ? theme.surfacePressed
                    : theme.surface,
                  borderColor: theme.border,
                },
              ]}>
              <View style={styles.cardTop}>
                <View style={styles.cardIdRow}>
                  <Text style={[styles.orderNum, { color: theme.text }]}>
                    #{item.order_id}
                  </Text>
                  {item.token_label ? (
                    <Badge label={item.token_label} tone="neutral" />
                  ) : null}
                  <Badge
                    label={item.table_no ? `Table ${item.table_no}` : 'Counter'}
                    tone="neutral"
                  />
                </View>
                <Text style={[styles.orderTotal, { color: theme.text }]}>
                  {formatCurrency(item.total, currency)}
                </Text>
              </View>

              <Text style={[styles.orderMeta, { color: theme.textSecondary }]}>
                {item.customer_name || 'Guest'}
                {item.customer_phone ? ` • ${item.customer_phone}` : ''} •{' '}
                {item.items?.length ?? 0} item(s) • {formatDateTime(item.created_at)}
              </Text>

              <View style={styles.badgesRow}>
                <Badge label={statusMeta.label} tone={statusMeta.tone} dot />
                <Badge label={payMeta.label} tone={payMeta.tone} />
                {item.payment_method ? (
                  <Badge label={item.payment_method.toUpperCase()} tone="info" />
                ) : null}
              </View>
            </Pressable>
          );
        }}
      />

      <OrderDetailModal
        order={selectedOrder}
        apiPrefix="/manager"
        currency={currency}
        onClose={() => setSelectedOrder(null)}
        onOrderUpdated={(updated) => {
          setSelectedOrder(updated);
          void fetchOrders();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
  },
  screenSub: {
    fontSize: 12,
    marginTop: 2,
  },
  toolbarRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  filterHeading: {
    fontSize: 12,
    fontWeight: '700',
  },
  orderCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.xs + 2,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  cardIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.xs + 2,
    flex: 1,
  },
  orderNum: {
    fontSize: 17,
    fontWeight: '900',
  },
  orderTotal: {
    fontSize: 16,
    fontWeight: '800',
  },
  orderMeta: {
    fontSize: 12,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
});
