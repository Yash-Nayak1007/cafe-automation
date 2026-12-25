import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import {
  formatCurrency,
  formatDateTime,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { OrderItem, OrderStatus, PaymentStatus } from '@/types/api';

interface SummaryRowProps {
  label: string;
  value: string;
  bold?: boolean;
  toneColor?: string;
}

function SummaryRow({ label, value, bold = false, toneColor }: SummaryRowProps) {
  const theme = useTheme();
  return (
    <View style={styles.summaryRow}>
      <Text
        style={[
          styles.summaryLabel,
          { color: bold ? theme.text : theme.textSecondary, fontWeight: bold ? '800' : '500' },
        ]}>
        {label}
      </Text>
      <Text
        style={[
          styles.summaryVal,
          {
            color: toneColor ?? theme.text,
            fontWeight: bold ? '800' : '700',
            fontSize: bold ? 17 : 14,
          },
        ]}>
        {value}
      </Text>
    </View>
  );
}

interface OrderItemsReceiptSectionProps {
  title?: string;
  tokenLabel?: string | null;
  status?: OrderStatus;
  items: OrderItem[];
  currency?: string;
}

export function OrderItemsReceiptSection({
  title,
  tokenLabel,
  status,
  items,
  currency = 'INR',
}: OrderItemsReceiptSectionProps) {
  const theme = useTheme();

  return (
    <View style={[styles.sectionBox, { borderColor: theme.border }]}>
      {title || tokenLabel || status ? (
        <View style={styles.sectionHeader}>
          <View style={styles.flex}>
            {title ? (
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                {title}
              </Text>
            ) : null}
            {tokenLabel ? (
              <Text style={[styles.tokenNote, { color: theme.textMuted }]}>
                Token {tokenLabel}
              </Text>
            ) : null}
          </View>
          {status ? (
            <Badge
              label={ORDER_STATUS_META[status]?.label ?? status}
              tone={ORDER_STATUS_META[status]?.tone ?? 'neutral'}
            />
          ) : null}
        </View>
      ) : null}

      <View style={styles.itemsList}>
        {items.map((item) => (
          <View key={item.order_item_id} style={styles.itemRow}>
            <View style={styles.flex}>
              <Text style={[styles.itemName, { color: theme.text }]}>
                {item.quantity}x {item.item_name_snapshot}
                {item.variant_snapshot ? ` (${item.variant_snapshot})` : ''}
              </Text>
              {item.addons.length > 0 ? (
                <Text style={[styles.itemMeta, { color: theme.textSecondary }]}>
                  + {item.addons.map((a) => a.name_snapshot).join(', ')}
                </Text>
              ) : null}
              {item.notes ? (
                <Text style={[styles.itemMeta, { color: theme.textMuted }]}>
                  Note: {item.notes}
                </Text>
              ) : null}
            </View>
            <Text style={[styles.itemPrice, { color: theme.text }]}>
              {formatCurrency(item.line_total, currency)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

interface OrderBillCardProps {
  heading: string;
  subtitle?: string | null;
  orderNumber: string;
  createdAt: string | null;
  tableNo?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  paymentStatus: PaymentStatus;
  paymentMethod?: string | null;
  razorpayPaymentId?: string | null;
  currency?: string;
  subtotal: number;
  discountAmount?: number;
  discountCode?: string | null;
  onlineDiscountAmount?: number;
  tax: number;
  total: number;
  children: React.ReactNode;
}

export function OrderBillCard({
  heading,
  subtitle,
  orderNumber,
  createdAt,
  tableNo,
  customerName,
  customerPhone,
  paymentStatus,
  paymentMethod,
  razorpayPaymentId,
  currency = 'INR',
  subtotal,
  discountAmount = 0,
  discountCode,
  onlineDiscountAmount = 0,
  tax,
  total,
  children,
}: OrderBillCardProps) {
  const theme = useTheme();
  const payMeta = PAYMENT_STATUS_META[paymentStatus] ?? PAYMENT_STATUS_META.pending;

  return (
    <Card>
      <View style={styles.billTop}>
        <View style={styles.flex}>
          <Text style={[styles.heading, { color: theme.text }]}>{heading}</Text>
          {subtitle ? (
            <Text style={[styles.metaText, { color: theme.textSecondary }]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Badge label={payMeta.label} tone={payMeta.tone} dot />
      </View>

      <View
        style={[
          styles.metaCard,
          { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
        ]}>
        <Text style={[styles.orderNum, { color: theme.text }]}>
          {orderNumber}
        </Text>
        <Text style={[styles.metaText, { color: theme.textSecondary }]}>
          {formatDateTime(createdAt)}
          {tableNo ? ` • Table ${tableNo}` : ''}
        </Text>
        {customerName ? (
          <Text style={[styles.metaText, { color: theme.textSecondary }]}>
            Guest: {customerName}
            {customerPhone ? ` (${customerPhone})` : ''}
          </Text>
        ) : null}
        {paymentMethod ? (
          <Text style={[styles.metaText, { color: theme.textMuted }]}>
            Method: {paymentMethod}
            {razorpayPaymentId ? ` • Ref ${razorpayPaymentId}` : ''}
          </Text>
        ) : null}
      </View>

      <View style={styles.sectionsWrap}>{children}</View>

      <View style={[styles.totalsBox, { borderTopColor: theme.border }]}>
        <SummaryRow label="Subtotal" value={formatCurrency(subtotal, currency)} />
        {discountAmount > 0 ? (
          <SummaryRow
            label={`Promo${discountCode ? ` (${discountCode})` : ''}`}
            value={`-${formatCurrency(discountAmount, currency)}`}
            toneColor={theme.success}
          />
        ) : null}
        {onlineDiscountAmount > 0 ? (
          <SummaryRow
            label="Online Payment Savings"
            value={`-${formatCurrency(onlineDiscountAmount, currency)}`}
            toneColor={theme.success}
          />
        ) : null}
        <SummaryRow label="Tax" value={formatCurrency(tax, currency)} />
        <View style={[styles.grandLine, { borderTopColor: theme.borderStrong }]}>
          <SummaryRow
            label="Total"
            value={formatCurrency(total, currency)}
            bold
          />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  billTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  flex: {
    flex: 1,
    gap: 2,
  },
  heading: {
    fontSize: 19,
    fontWeight: '800',
  },
  metaCard: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 3,
  },
  orderNum: {
    fontSize: 14,
    fontWeight: '800',
  },
  metaText: {
    fontSize: 12,
    lineHeight: 17,
  },
  sectionsWrap: {
    gap: Spacing.md,
  },
  sectionBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  tokenNote: {
    fontSize: 12,
    fontWeight: '700',
  },
  itemsList: {
    gap: Spacing.sm,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '700',
  },
  itemMeta: {
    fontSize: 12,
    lineHeight: 16,
  },
  itemPrice: {
    fontSize: 14,
    fontWeight: '700',
  },
  totalsBox: {
    borderTopWidth: 1,
    paddingTop: Spacing.md,
    gap: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 14,
  },
  summaryVal: {
    fontSize: 14,
  },
  grandLine: {
    borderTopWidth: 1,
    paddingTop: Spacing.sm,
    marginTop: 4,
  },
});
