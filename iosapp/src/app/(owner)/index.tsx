import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, ownerApi } from '@/api';
import {
  Badge,
  Button,
  Card,
  ChipSelector,
  ColdStartBanner,
  EmptyState,
  ErrorState,
  LoadingState,
  RoleHeader,
  ScreenContainer,
} from '@/components';
import { formatCurrency, formatTime } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { usePolling } from '@/hooks/usePolling';
import { useTheme } from '@/hooks/useTheme';
import type {
  Order,
  OwnerDashboardResponse,
  SubscriptionResponse,
  TopItemEntry,
} from '@/types/api';

type DaysWindow = '7' | '30' | '90';
type LimitWindow = '5' | '10' | '20';

export default function OwnerReportsScreen() {
  const theme = useTheme();
  const { serverWaking } = useAuth();

  const [days, setDays] = useState<DaysWindow>('30');
  const [limit, setLimit] = useState<LimitWindow>('10');

  const [dashboard, setDashboard] = useState<OwnerDashboardResponse | null>(null);
  const [topItems, setTopItems] = useState<TopItemEntry[]>([]);
  const [ordersForTrend, setOrdersForTrend] = useState<Order[]>([]);
  const [subInfo, setSubInfo] = useState<SubscriptionResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOrdersForTrend = useCallback(async () => {
    const first = await ownerApi.listOrders({ limit: 100, offset: 0 });
    let collected = first.orders ?? [];
    const total = first.total ?? 0;
    for (
      let nextOffset = 100;
      nextOffset < Math.min(total, 400);
      nextOffset += 100
    ) {
      const page = await ownerApi.listOrders({
        limit: 100,
        offset: nextOffset,
      });
      collected = collected.concat(page.orders ?? []);
    }
    return collected;
  }, []);

  const loadReports = useCallback(async () => {
    try {
      const [dashRes, topRes, trendOrders, subRes] = await Promise.all([
        ownerApi.getDashboard(),
        ownerApi.getTopItems({ days: Number(days), limit: Number(limit) }),
        fetchOrdersForTrend(),
        ownerApi.getSubscription().catch(() => null),
      ]);
      setDashboard(dashRes);
      setTopItems(topRes.top_items ?? []);
      setOrdersForTrend(trendOrders);
      if (subRes) setSubInfo(subRes);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load owner reports',
      );
    } finally {
      setLoading(false);
    }
  }, [days, fetchOrdersForTrend, limit]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(
    loadReports,
    15_000,
    { enabled: true, immediate: false },
  );

  const currency = dashboard?.revenue?.currency || 'INR';

  const nonCancelledCount = useMemo(() => {
    if (!dashboard?.orders) return 0;
    return Math.max(
      0,
      (dashboard.orders.total ?? 0) - (dashboard.orders.cancelled ?? 0),
    );
  }, [dashboard]);

  const avgOrderValue = useMemo(() => {
    if (!dashboard?.revenue || nonCancelledCount === 0) return 0;
    return Number(dashboard.revenue.total_revenue || 0) / nonCancelledCount;
  }, [dashboard, nonCancelledCount]);

  const statusBreakdown = useMemo(() => {
    const o = dashboard?.orders;
    if (!o) return [];
    return [
      { label: 'Pending', count: o.pending, color: theme.warning },
      { label: 'Preparing', count: o.preparing, color: theme.info },
      { label: 'Ready', count: o.ready, color: theme.success },
      { label: 'Served', count: o.served, color: theme.textSecondary },
      { label: 'Cancelled', count: o.cancelled, color: theme.danger },
    ];
  }, [dashboard, theme]);

  const dailyTrend = useMemo(() => {
    const daysInt = Number(days) || 30;
    const cutoffMs = Date.now() - daysInt * 24 * 60 * 60 * 1000;
    const grouped = new Map<
      string,
      { date: string; revenue: number; orders: number }
    >();

    for (const order of ordersForTrend) {
      if (order.status === 'cancelled' || !order.created_at) continue;
      const dt = new Date(order.created_at);
      if (Number.isNaN(dt.getTime()) || dt.getTime() < cutoffMs) continue;
      const key = dt.toISOString().slice(0, 10);
      const prev = grouped.get(key) ?? { date: key, revenue: 0, orders: 0 };
      prev.revenue = Number((prev.revenue + Number(order.total || 0)).toFixed(2));
      prev.orders += 1;
      grouped.set(key, prev);
    }

    const sorted = Array.from(grouped.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 14);
    const maxRev = Math.max(1, ...sorted.map((s) => s.revenue));

    return sorted.map((entry) => ({
      ...entry,
      ratio: entry.revenue / maxRev,
      label: new Date(`${entry.date}T00:00:00`).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      }),
    }));
  }, [days, ordersForTrend]);

  const topItemMaxQty = useMemo(
    () => Math.max(1, ...topItems.map((i) => i.quantity_sold)),
    [topItems],
  );

  if (loading && !dashboard) {
    return (
      <ScreenContainer edges={['top', 'left', 'right']}>
        <RoleHeader portal="owner" />
        <LoadingState
          message="Loading owner analytics…"
          serverWaking={serverWaking}
        />
      </ScreenContainer>
    );
  }

  if (error && !dashboard) {
    return (
      <ScreenContainer edges={['top', 'left', 'right']} scroll>
        <RoleHeader portal="owner" />
        <ErrorState
          title="Reports Unavailable"
          message={error}
          onRetry={() => void refreshNow()}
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

      {subInfo?.is_read_only ? (
        <View
          style={[
            styles.alertBox,
            { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
          ]}>
          <Ionicons name="alert-circle" size={18} color={theme.danger} />
          <Text style={[styles.alertText, { color: theme.danger }]}>
            Subscription is {subInfo.subscription?.status || 'expired'} — cafe writes are in read-only mode.
          </Text>
        </View>
      ) : null}

      <View style={styles.sectionHeader}>
        <View style={styles.headerCopy}>
          <Text style={[styles.screenTitle, { color: theme.text }]}>
            Reports & Analytics
          </Text>
          <Text style={[styles.screenSub, { color: theme.textSecondary }]}>
            {lastUpdated
              ? `Synced ${formatTime(lastUpdated.toISOString())}`
              : 'Cafe performance overview'}
            {subInfo?.subscription?.plan
              ? ` • ${subInfo.subscription.plan.name} (${subInfo.subscription.status})`
              : ''}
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

      {/* 2x2 KPIs */}
      <View style={styles.kpiGrid}>
        <KpiTile
          label="Total Revenue"
          value={formatCurrency(dashboard?.revenue?.total_revenue, currency)}
          sub={`Today: ${formatCurrency(dashboard?.revenue?.today_revenue, currency)}`}
          icon="cash-outline"
          color={theme.primary}
        />
        <KpiTile
          label="Paid vs Pending"
          value={formatCurrency(dashboard?.revenue?.paid_revenue, currency)}
          sub={`Unpaid: ${formatCurrency(dashboard?.revenue?.pending_payment_amount, currency)}`}
          icon="wallet-outline"
          color={theme.success}
        />
        <KpiTile
          label="Total Orders"
          value={String(dashboard?.orders?.total ?? 0)}
          sub={`Today: ${dashboard?.orders?.today_total ?? 0} • Avg: ${formatCurrency(avgOrderValue, currency)}`}
          icon="bag-handle-outline"
          color={theme.info}
        />
        <KpiTile
          label="Active Queue"
          value={String(dashboard?.orders?.active ?? 0)}
          sub={`${dashboard?.orders?.pending ?? 0} pending • ${dashboard?.orders?.preparing ?? 0} prep • ${dashboard?.orders?.ready ?? 0} ready`}
          icon="flame-outline"
          color={theme.warning}
        />
      </View>

      {/* Status Breakdown */}
      <Card>
        <Text style={[styles.cardTitle, { color: theme.text }]}>
          Orders by Status
        </Text>
        {(dashboard?.orders?.total ?? 0) === 0 ? (
          <EmptyState
            icon="pie-chart-outline"
            title="No orders yet"
            description="Status breakdown populates once orders are placed."
          />
        ) : (
          <View style={styles.statusList}>
            {statusBreakdown.map((item) => {
              const pct =
                dashboard?.orders?.total
                  ? Math.round((item.count / dashboard.orders.total) * 100)
                  : 0;
              return (
                <View key={item.label} style={styles.statusRow}>
                  <View style={styles.statusLabelCluster}>
                    <View
                      style={[
                        styles.dot,
                        { backgroundColor: item.color },
                      ]}
                    />
                    <Text style={[styles.statusName, { color: theme.text }]}>
                      {item.label}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.barTrack,
                      { backgroundColor: theme.surfaceElevated },
                    ]}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          width: `${Math.max(pct > 0 ? 4 : 0, pct)}%`,
                          backgroundColor: item.color,
                        },
                      ]}
                    />
                  </View>
                  <Text style={[styles.statusCount, { color: theme.text }]}>
                    {item.count}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </Card>

      {/* Daily Revenue Trend */}
      <Card>
        <View style={styles.cardTopRow}>
          <View>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Daily Revenue
            </Text>
            <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
              Non-cancelled orders (last {days} days, latest 14 days shown)
            </Text>
          </View>
        </View>

        <ChipSelector
          value={days}
          onChange={setDays}
          options={[
            { value: '7', label: '7 Days' },
            { value: '30', label: '30 Days' },
            { value: '90', label: '90 Days' },
          ]}
        />

        {dailyTrend.length === 0 ? (
          <EmptyState
            icon="trending-up-outline"
            title="No revenue in range"
            description="Completed or active non-cancelled orders appear here."
          />
        ) : (
          <View style={styles.trendList}>
            {dailyTrend.map((day) => (
              <View key={day.date} style={styles.trendRow}>
                <View style={styles.trendHeader}>
                  <Text style={[styles.trendDate, { color: theme.text }]}>
                    {day.label}
                  </Text>
                  <Text style={[styles.trendMeta, { color: theme.textSecondary }]}>
                    {day.orders} order(s) •{' '}
                    <Text style={{ fontWeight: '800', color: theme.text }}>
                      {formatCurrency(day.revenue, currency)}
                    </Text>
                  </Text>
                </View>
                <View
                  style={[
                    styles.barTrackFull,
                    { backgroundColor: theme.surfaceElevated },
                  ]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${Math.max(4, Math.round(day.ratio * 100))}%`,
                        backgroundColor: theme.primary,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </Card>

      {/* Top Selling Items */}
      <Card>
        <View style={styles.cardTopRow}>
          <View style={styles.flex}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Top Selling Items
            </Text>
            <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
              Ranked by quantity sold
            </Text>
          </View>
        </View>

        <ChipSelector
          value={limit}
          onChange={setLimit}
          options={[
            { value: '5', label: 'Top 5' },
            { value: '10', label: 'Top 10' },
            { value: '20', label: 'Top 20' },
          ]}
        />

        {topItems.length === 0 ? (
          <EmptyState
            icon="trophy-outline"
            title="No item sales in window"
            description="Orders in this date range will populate best-sellers."
          />
        ) : (
          <View style={styles.topList}>
            {topItems.map((item, idx) => {
              const pct = Math.max(
                5,
                Math.round((item.quantity_sold / topItemMaxQty) * 100),
              );
              return (
                <View
                  key={`${item.item_id ?? item.item_name}-${idx}`}
                  style={[
                    styles.topItemBox,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}>
                  <View style={styles.topItemHeader}>
                    <Badge label={`#${idx + 1}`} tone="accent" />
                    <Text
                      style={[styles.topItemName, { color: theme.text }]}
                      numberOfLines={1}>
                      {item.item_name}
                    </Text>
                    <Text style={[styles.topItemRev, { color: theme.text }]}>
                      {formatCurrency(item.revenue, currency)}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.barTrackFull,
                      { backgroundColor: theme.surface },
                    ]}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${pct}%`, backgroundColor: theme.primary },
                      ]}
                    />
                  </View>
                  <Text style={[styles.topItemSub, { color: theme.textMuted }]}>
                    {item.quantity_sold} sold across {item.order_count} order(s)
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </Card>

      {/* Operations Snapshot */}
      <Card>
        <Text style={[styles.cardTitle, { color: theme.text }]}>
          Catalog & Team Snapshot
        </Text>
        <View style={styles.snapshotGrid}>
          <SnapshotStat
            label="Menu Items"
            value={`${dashboard?.menu?.available_items ?? 0}/${dashboard?.menu?.total_items ?? 0}`}
            sub={`${dashboard?.menu?.out_of_stock_items ?? 0} out of stock`}
          />
          <SnapshotStat
            label="Categories"
            value={`${dashboard?.menu?.active_categories ?? 0}/${dashboard?.menu?.total_categories ?? 0}`}
            sub="Active on menu"
          />
          <SnapshotStat
            label="Active Team"
            value={`${dashboard?.staff?.active_users ?? 0}/${dashboard?.staff?.total_users ?? 0}`}
            sub={`${dashboard?.staff?.owners ?? 0}O • ${dashboard?.staff?.managers ?? 0}M • ${dashboard?.staff?.staff ?? 0}S`}
          />
          <SnapshotStat
            label="Discounts"
            value={`${dashboard?.discounts?.active ?? 0}/${dashboard?.discounts?.total ?? 0}`}
            sub="Active promos"
          />
        </View>
      </Card>
    </ScreenContainer>
  );
}

function KpiTile({
  label,
  value,
  sub,
  icon,
  color,
}: {
  label: string;
  value: string;
  sub: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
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
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <Text style={[styles.kpiVal, { color: theme.text }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.kpiSub, { color: theme.textSecondary }]} numberOfLines={2}>
        {sub}
      </Text>
    </View>
  );
}

function SnapshotStat({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.snapTile,
        { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
      ]}>
      <Text style={[styles.snapLabel, { color: theme.textMuted }]}>{label}</Text>
      <Text style={[styles.snapValue, { color: theme.text }]}>{value}</Text>
      <Text style={[styles.snapSub, { color: theme.textSecondary }]}>{sub}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  alertBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  alertText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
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
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  kpiVal: {
    fontSize: 19,
    fontWeight: '900',
  },
  kpiSub: {
    fontSize: 11,
    lineHeight: 15,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  cardSub: {
    fontSize: 12,
    marginTop: 2,
  },
  statusList: {
    gap: Spacing.sm,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  statusLabelCluster: {
    width: 84,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusName: {
    fontSize: 13,
    fontWeight: '600',
  },
  barTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  barTrackFull: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 4,
  },
  statusCount: {
    width: 34,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '800',
  },
  trendList: {
    gap: Spacing.sm + 2,
  },
  trendRow: {
    gap: 5,
  },
  trendHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  trendDate: {
    fontSize: 13,
    fontWeight: '700',
  },
  trendMeta: {
    fontSize: 12,
  },
  topList: {
    gap: Spacing.sm,
  },
  topItemBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 6,
  },
  topItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  topItemName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
  },
  topItemRev: {
    fontSize: 14,
    fontWeight: '800',
  },
  topItemSub: {
    fontSize: 12,
    fontWeight: '600',
  },
  snapshotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  snapTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 3,
  },
  snapLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  snapValue: {
    fontSize: 18,
    fontWeight: '900',
  },
  snapSub: {
    fontSize: 11,
  },
});
