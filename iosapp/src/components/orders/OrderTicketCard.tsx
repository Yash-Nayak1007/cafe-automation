import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  canStaffCancelOrder,
  formatCurrency,
  formatTime,
  getElapsedMinutes,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Order, OrderStatus } from '@/types/api';

interface OrderTicketCardProps {
  order: Order;
  currency?: string;
  mode: 'kitchen' | 'stall';
  nowMs: number;
  isNew?: boolean;
  busy?: boolean;
  onAdvanceStatus: (order: Order, nextStatus: OrderStatus) => void;
  onCancelOrder: (order: Order) => void;
  onOpenHandover?: (order: Order) => void;
}

export function OrderTicketCard({
  order,
  currency = 'INR',
  mode,
  nowMs,
  isNew = false,
  busy = false,
  onAdvanceStatus,
  onCancelOrder,
  onOpenHandover,
}: OrderTicketCardProps) {
  const theme = useTheme();
  const elapsedMin = getElapsedMinutes(order.created_at, nowMs);
  const statusMeta = ORDER_STATUS_META[order.status];
  const payMeta = PAYMENT_STATUS_META[order.payment_status];

  const elapsedTone =
    elapsedMin >= 20 ? 'danger' : elapsedMin >= 10 ? 'warning' : 'success';

  const borderColor = isNew
    ? theme.primary
    : elapsedMin >= 20
      ? theme.danger
      : elapsedMin >= 10
        ? theme.warning
        : theme.border;

  const isPaid = order.payment_status === 'paid';
  const isCounter =
    order.payment_mode === 'counter' || (!isPaid && order.payment_method === 'counter');

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor,
          borderWidth: isNew || elapsedMin >= 10 ? 2 : 1,
        },
      ]}>
      {/* Ticket Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.surfaceElevated,
            borderBottomColor: theme.border,
          },
        ]}>
        <View style={styles.headerTop}>
          <View style={styles.titleCluster}>
            {mode === 'stall' && order.token_label ? (
              <View style={[styles.tokenPill, { backgroundColor: theme.text }]}>
                <Text style={[styles.tokenText, { color: theme.background }]}>
                  {order.token_label}
                </Text>
              </View>
            ) : (
              <Text style={[styles.orderNum, { color: theme.text }]}>
                #{order.order_id}
              </Text>
            )}

            {mode === 'kitchen' ? (
              <View style={[styles.tablePill, { backgroundColor: theme.text }]}>
                <Text style={[styles.tablePillText, { color: theme.background }]}>
                  {order.table_no ? `Table ${order.table_no}` : 'Counter'}
                </Text>
              </View>
            ) : null}

            {isNew ? <Badge label="NEW" tone="accent" /> : null}
          </View>

          <Badge label={`${elapsedMin}m`} tone={elapsedTone} />
        </View>

        <View style={styles.metaLine}>
          <Text style={[styles.subText, { color: theme.textSecondary }]} numberOfLines={1}>
            {mode === 'stall' ? `Order #${order.order_id} • ` : ''}
            {order.customer_name || 'Guest'} • {formatTime(order.created_at)}
          </Text>
          <Text style={[styles.totalText, { color: theme.text }]}>
            {formatCurrency(order.total, currency)}
          </Text>
        </View>

        <View style={styles.badgeRow}>
          <Badge label={statusMeta.label} tone={statusMeta.tone} dot />
          {mode === 'stall' && !isPaid ? (
            <Badge
              label={
                isCounter
                  ? `Collect ${formatCurrency(order.total, currency)}`
                  : `Unpaid ${formatCurrency(order.total, currency)}`
              }
              tone="warning"
            />
          ) : (
            <Badge label={payMeta.label} tone={payMeta.tone} />
          )}
        </View>
      </View>

      {/* Ticket Items */}
      <View style={styles.itemsBody}>
        {(order.items ?? []).map((item) => (
          <View
            key={item.order_item_id}
            style={[
              styles.itemRow,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
              },
            ]}>
            <View style={styles.itemTop}>
              <View style={[styles.qtyBox, { backgroundColor: theme.primary }]}>
                <Text style={[styles.qtyText, { color: theme.onPrimary }]}>
                  {item.quantity}×
                </Text>
              </View>
              <View style={styles.itemInfo}>
                <Text style={[styles.itemName, { color: theme.text }]}>
                  {item.item_name_snapshot}
                </Text>
                {item.variant_snapshot ? (
                  <Text style={[styles.variantText, { color: theme.primary }]}>
                    {item.variant_snapshot}
                  </Text>
                ) : null}
                {item.addons?.length > 0 ? (
                  <Text style={[styles.addonsText, { color: theme.textSecondary }]}>
                    + {item.addons.map((a) => a.name_snapshot).join(', ')}
                  </Text>
                ) : null}
                {item.notes ? (
                  <View style={[styles.noteBox, { backgroundColor: theme.warningSoft }]}>
                    <Text style={[styles.noteText, { color: theme.warning }]}>
                      NOTE: {item.notes}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        ))}
      </View>

      {/* One-Tap Action Footer */}
      <View
        style={[
          styles.footer,
          {
            backgroundColor: theme.surfaceElevated,
            borderTopColor: theme.border,
          },
        ]}>
        {mode === 'stall' && order.status === 'ready' && onOpenHandover ? (
          <Button
            title={`Hand Over (${order.token_label || `#${order.order_id}`})`}
            onPress={() => onOpenHandover(order)}
            variant="secondary"
            size="md"
            style={styles.primaryAction}
            leftIcon={<Ionicons name="shield-checkmark-outline" size={18} color={theme.text} />}
          />
        ) : statusMeta.nextStatus && statusMeta.nextLabel ? (
          <Button
            title={
              mode === 'stall' && order.status === 'preparing'
                ? 'Mark Ready & Alert'
                : statusMeta.nextLabel
            }
            onPress={() =>
              onAdvanceStatus(order, statusMeta.nextStatus as OrderStatus)
            }
            loading={busy}
            variant="primary"
            size="md"
            style={styles.primaryAction}
            leftIcon={
              <Ionicons
                name={
                  order.status === 'pending'
                    ? 'flame-outline'
                    : order.status === 'preparing'
                      ? 'checkmark-circle-outline'
                      : 'restaurant-outline'
                }
                size={18}
                color={theme.onPrimary}
              />
            }
          />
        ) : null}

        {(mode === 'kitchen'
          ? canStaffCancelOrder(order.status)
          : order.status === 'pending') ? (
          <Button
            title="Cancel"
            accessibilityLabel={`Cancel order #${order.order_id}`}
            onPress={() => onCancelOrder(order)}
            disabled={busy}
            variant="outline"
            size="md"
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
  header: {
    padding: Spacing.md,
    borderBottomWidth: 1,
    gap: Spacing.xs + 2,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  titleCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    flex: 1,
  },
  orderNum: {
    fontSize: 20,
    fontWeight: '900',
  },
  tokenPill: {
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 4,
  },
  tokenText: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  tablePill: {
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 3,
  },
  tablePillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  subText: {
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  totalText: {
    fontSize: 14,
    fontWeight: '800',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  itemsBody: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  itemRow: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.sm + 2,
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm + 2,
  },
  qtyBox: {
    minWidth: 32,
    height: 28,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  qtyText: {
    fontSize: 13,
    fontWeight: '900',
  },
  itemInfo: {
    flex: 1,
    gap: 2,
  },
  itemName: {
    fontSize: 15,
    fontWeight: '700',
  },
  variantText: {
    fontSize: 12,
    fontWeight: '700',
  },
  addonsText: {
    fontSize: 12,
    fontWeight: '500',
  },
  noteBox: {
    marginTop: 4,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  noteText: {
    fontSize: 12,
    fontWeight: '700',
  },
  footer: {
    padding: Spacing.md,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  primaryAction: {
    flex: 1,
  },
});
