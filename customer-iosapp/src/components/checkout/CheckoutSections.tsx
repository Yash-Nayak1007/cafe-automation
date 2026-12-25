import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { formatCurrency } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import type { CartItem } from '@/context/CartContext';
import { useTheme } from '@/hooks/useTheme';
import type { PaymentMode, RazorpayGatewayStatus } from '@/types/api';

interface CartLineItemsSectionProps {
  title?: string;
  items: CartItem[];
  currency: string;
  onUpdateQty: (key: string, nextQty: number) => void;
}

export function CartLineItemsSection({
  title,
  items,
  currency,
  onUpdateQty,
}: CartLineItemsSectionProps) {
  const theme = useTheme();

  return (
    <Card>
      {title ? (
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{title}</Text>
      ) : null}

      <View style={styles.list}>
        {items.map((item) => {
          const lineTotal = (item.unitPrice + item.addonsTotal) * item.quantity;
          return (
            <View
              key={item.key}
              style={[styles.row, { borderBottomColor: theme.border }]}>
              <View style={styles.itemLeft}>
                <View style={styles.itemTitleRow}>
                  <View
                    style={[
                      styles.vegBox,
                      { borderColor: item.isVeg ? '#15803D' : '#B91C1C' },
                    ]}>
                    <View
                      style={[
                        styles.vegDot,
                        { backgroundColor: item.isVeg ? '#15803D' : '#B91C1C' },
                      ]}
                    />
                  </View>
                  <Text style={[styles.itemName, { color: theme.text }]}>
                    {item.itemName}
                    {item.variantLabel ? ` (${item.variantLabel})` : ''}
                  </Text>
                </View>

                {item.addons.length > 0 ? (
                  <Text style={[styles.itemMeta, { color: theme.textSecondary }]}>
                    + {item.addons.map((a) => a.name).join(', ')}
                  </Text>
                ) : null}
                {item.notes ? (
                  <Text style={[styles.itemMeta, { color: theme.textMuted }]}>
                    Note: {item.notes}
                  </Text>
                ) : null}

                <Text style={[styles.priceText, { color: theme.text }]}>
                  {formatCurrency(lineTotal, currency)}
                </Text>
              </View>

              <View style={[styles.qtyBox, { borderColor: theme.border }]}>
                <Pressable
                  hitSlop={8}
                  onPress={() => onUpdateQty(item.key, item.quantity - 1)}
                  style={styles.qtyBtn}>
                  <Ionicons
                    name={item.quantity <= 1 ? 'trash-outline' : 'remove'}
                    size={16}
                    color={item.quantity <= 1 ? theme.danger : theme.text}
                  />
                </Pressable>
                <Text style={[styles.qtyNum, { color: theme.text }]}>
                  {item.quantity}
                </Text>
                <Pressable
                  hitSlop={8}
                  onPress={() => onUpdateQty(item.key, item.quantity + 1)}
                  style={styles.qtyBtn}>
                  <Ionicons name="add" size={16} color={theme.text} />
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

interface PaymentModeCardProps {
  paymentMode: PaymentMode;
  onChangeMode: (mode: PaymentMode) => void;
  onlineTotal?: number | null;
  counterTotal?: number | null;
  onlineSavings?: number;
  currency: string;
  gatewayStatus: RazorpayGatewayStatus | null;
}

export function PaymentModeCard({
  paymentMode,
  onChangeMode,
  onlineTotal,
  counterTotal,
  onlineSavings = 0,
  currency,
  gatewayStatus,
}: PaymentModeCardProps) {
  const theme = useTheme();

  const onlineSub = gatewayStatus
    ? gatewayStatus.live_checkout_ready
      ? 'Pay now with UPI, card, or wallet via Razorpay'
      : gatewayStatus.mock_mode
        ? 'Gateway in server test/mock mode'
        : 'Online gateway unavailable; creates pending order'
    : 'Checking payment gateway…';

  return (
    <Card>
      <View style={styles.headerRow}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Payment Method
        </Text>
        {onlineSavings > 0 ? (
          <Badge
            label={`Save ${formatCurrency(onlineSavings, currency)} Online`}
            tone="success"
          />
        ) : null}
      </View>

      <Pressable
        onPress={() => onChangeMode('online')}
        style={[
          styles.modeOption,
          {
            backgroundColor:
              paymentMode === 'online' ? theme.primarySoft : theme.surfaceElevated,
            borderColor:
              paymentMode === 'online' ? theme.primary : theme.border,
          },
        ]}>
        <Ionicons
          name={
            paymentMode === 'online' ? 'radio-button-on' : 'radio-button-off'
          }
          size={20}
          color={paymentMode === 'online' ? theme.primary : theme.textMuted}
        />
        <View style={styles.modeCopy}>
          <Text style={[styles.modeTitle, { color: theme.text }]}>
            Pay Online (Razorpay)
          </Text>
          <Text style={[styles.modeDesc, { color: theme.textSecondary }]}>
            {onlineSub}
          </Text>
        </View>
        {onlineTotal !== null && onlineTotal !== undefined ? (
          <Text style={[styles.modePrice, { color: theme.text }]}>
            {formatCurrency(onlineTotal, currency)}
          </Text>
        ) : null}
      </Pressable>

      <Pressable
        onPress={() => onChangeMode('counter')}
        style={[
          styles.modeOption,
          {
            backgroundColor:
              paymentMode === 'counter' ? theme.primarySoft : theme.surfaceElevated,
            borderColor:
              paymentMode === 'counter' ? theme.primary : theme.border,
          },
        ]}>
        <Ionicons
          name={
            paymentMode === 'counter' ? 'radio-button-on' : 'radio-button-off'
          }
          size={20}
          color={paymentMode === 'counter' ? theme.primary : theme.textMuted}
        />
        <View style={styles.modeCopy}>
          <Text style={[styles.modeTitle, { color: theme.text }]}>
            Pay at Counter
          </Text>
          <Text style={[styles.modeDesc, { color: theme.textSecondary }]}>
            Cash, UPI, or card when collecting or dining
          </Text>
        </View>
        {counterTotal !== null && counterTotal !== undefined ? (
          <Text style={[styles.modePrice, { color: theme.text }]}>
            {formatCurrency(counterTotal, currency)}
          </Text>
        ) : null}
      </Pressable>
    </Card>
  );
}

interface QuoteBreakdownCardProps {
  currency: string;
  subtotal: number;
  discountAmount: number;
  onlineDiscountAmount: number;
  tax: number;
  total: number;
  loading?: boolean;
  error?: string | null;
}

export function QuoteBreakdownCard({
  currency,
  subtotal,
  discountAmount,
  onlineDiscountAmount,
  tax,
  total,
  loading = false,
  error = null,
}: QuoteBreakdownCardProps) {
  const theme = useTheme();

  return (
    <Card>
      <View style={styles.headerRow}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Bill Summary
        </Text>
        {loading ? <Badge label="Updating…" tone="neutral" /> : null}
      </View>

      {error ? (
        <View
          style={[
            styles.errBox,
            { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
          ]}>
          <Text style={[styles.errText, { color: theme.danger }]}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.breakdown}>
        <View style={styles.summaryRow}>
          <Text style={[styles.sumLabel, { color: theme.textSecondary }]}>
            Subtotal
          </Text>
          <Text style={[styles.sumVal, { color: theme.text }]}>
            {formatCurrency(subtotal, currency)}
          </Text>
        </View>

        {discountAmount > 0 ? (
          <View style={styles.summaryRow}>
            <Text style={[styles.sumLabel, { color: theme.success }]}>
              Promo Discount
            </Text>
            <Text style={[styles.sumVal, { color: theme.success }]}>
              -{formatCurrency(discountAmount, currency)}
            </Text>
          </View>
        ) : null}

        {onlineDiscountAmount > 0 ? (
          <View style={styles.summaryRow}>
            <Text style={[styles.sumLabel, { color: theme.success }]}>
              Online Pay Discount
            </Text>
            <Text style={[styles.sumVal, { color: theme.success }]}>
              -{formatCurrency(onlineDiscountAmount, currency)}
            </Text>
          </View>
        ) : null}

        <View style={styles.summaryRow}>
          <Text style={[styles.sumLabel, { color: theme.textSecondary }]}>
            Taxes
          </Text>
          <Text style={[styles.sumVal, { color: theme.text }]}>
            {formatCurrency(tax, currency)}
          </Text>
        </View>

        <View style={[styles.totalDivider, { borderTopColor: theme.borderStrong }]}>
          <Text style={[styles.totalLabel, { color: theme.text }]}>Total</Text>
          <Text style={[styles.totalVal, { color: theme.primary }]}>
            {formatCurrency(total, currency)}
          </Text>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  list: {
    gap: Spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingBottom: Spacing.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  itemLeft: {
    flex: 1,
    gap: 3,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  vegBox: {
    width: 14,
    height: 14,
    borderRadius: 3,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vegDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  itemName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  itemMeta: {
    fontSize: 12,
    lineHeight: 16,
  },
  priceText: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  qtyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 4,
    height: 36,
    gap: 6,
  },
  qtyBtn: {
    padding: 6,
  },
  qtyNum: {
    fontSize: 14,
    fontWeight: '800',
    minWidth: 18,
    textAlign: 'center',
  },
  modeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
  },
  modeCopy: {
    flex: 1,
    gap: 2,
  },
  modeTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  modeDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  modePrice: {
    fontSize: 14,
    fontWeight: '800',
  },
  errBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.sm + 2,
  },
  errText: {
    fontSize: 13,
    fontWeight: '600',
  },
  breakdown: {
    gap: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sumLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  sumVal: {
    fontSize: 14,
    fontWeight: '700',
  },
  totalDivider: {
    borderTopWidth: 1,
    paddingTop: Spacing.sm,
    marginTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '800',
  },
  totalVal: {
    fontSize: 18,
    fontWeight: '800',
  },
});
