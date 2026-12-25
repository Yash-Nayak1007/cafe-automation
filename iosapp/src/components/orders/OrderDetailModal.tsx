import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, createScopedOrdersApi, type StaffApiPrefix } from '@/api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { TextField } from '@/components/ui/TextField';
import {
  canStaffCancelOrder,
  formatCurrency,
  formatDateTime,
  ORDER_STATUS_META,
  PAYMENT_METHOD_OPTIONS,
  PAYMENT_STATUS_META,
} from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Order, OrderStatus, PaymentStatus } from '@/types/api';

interface OrderDetailModalProps {
  order: Order | null;
  apiPrefix: StaffApiPrefix;
  currency?: string;
  onClose: () => void;
  onOrderUpdated: (updated: Order) => void;
}

export function OrderDetailModal({
  order,
  apiPrefix,
  currency = 'INR',
  onClose,
  onOrderUpdated,
}: OrderDetailModalProps) {
  const theme = useTheme();
  const ordersApi = React.useMemo(
    () => createScopedOrdersApi(apiPrefix),
    [apiPrefix],
  );

  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('pending');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [tableNo, setTableNo] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [busyAction, setBusyAction] = useState<
    '' | 'status' | 'payment' | 'details' | 'cancel'
  >('');

  useEffect(() => {
    if (!order) return;
    setPaymentStatus(order.payment_status);
    setPaymentMethod(order.payment_method ?? '');
    setTableNo(order.table_no ?? '');
    setCustomerName(order.customer_name ?? '');
    setCustomerPhone(order.customer_phone ?? '');
  }, [order]);

  if (!order) return null;

  const statusMeta = ORDER_STATUS_META[order.status];
  const payMeta = PAYMENT_STATUS_META[order.payment_status];

  const handleStatusTransition = async (nextStatus: OrderStatus) => {
    setBusyAction('status');
    try {
      const res = await ordersApi.updateOrderStatus(order.order_id, nextStatus);
      onOrderUpdated(res.order);
    } catch (err) {
      Alert.alert(
        'Status Update Failed',
        err instanceof ApiClientError ? err.message : 'Unable to update status',
      );
    } finally {
      setBusyAction('');
    }
  };

  const handleSavePayment = async () => {
    setBusyAction('payment');
    try {
      const res = await ordersApi.updateOrderPayment(order.order_id, {
        payment_status: paymentStatus,
        payment_method: paymentMethod.trim() || null,
      });
      onOrderUpdated(res.order);
      Alert.alert('Saved', 'Payment details updated.');
    } catch (err) {
      Alert.alert(
        'Payment Update Failed',
        err instanceof ApiClientError ? err.message : 'Unable to update payment',
      );
    } finally {
      setBusyAction('');
    }
  };

  const handleSaveGuestDetails = async () => {
    setBusyAction('details');
    try {
      const res = await ordersApi.updateOrder(order.order_id, {
        table_no: tableNo.trim() || null,
        customer_name: customerName.trim() || null,
        customer_phone: customerPhone.trim() || null,
        payment_method: paymentMethod.trim() || null,
      });
      onOrderUpdated(res.order);
      Alert.alert('Saved', 'Order guest details updated.');
    } catch (err) {
      Alert.alert(
        'Update Failed',
        err instanceof ApiClientError ? err.message : 'Unable to update guest details',
      );
    } finally {
      setBusyAction('');
    }
  };

  const confirmCancel = () => {
    Alert.alert(
      `Cancel Order #${order.order_id}?`,
      'Cancelled orders cannot be reopened and are excluded from revenue.',
      [
        { text: 'Keep Order', style: 'cancel' },
        {
          text: 'Cancel Order',
          style: 'destructive',
          onPress: () => {
            setBusyAction('cancel');
            void ordersApi
              .cancelOrder(order.order_id)
              .then((res) => {
                onOrderUpdated(res.order);
              })
              .catch((err) => {
                Alert.alert(
                  'Cancel Failed',
                  err instanceof ApiClientError
                    ? err.message
                    : 'Unable to cancel order',
                );
              })
              .finally(() => setBusyAction(''));
          },
        },
      ],
    );
  };

  return (
    <Modal
      visible={Boolean(order)}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <SafeAreaView
        edges={['top', 'left', 'right', 'bottom']}
        style={[styles.safe, { backgroundColor: theme.background }]}>
        <View style={[styles.topBar, { borderBottomColor: theme.border }]}>
          <View style={styles.topTitleWrap}>
            <Text style={[styles.title, { color: theme.text }]}>
              Order #{order.order_id}
              {order.token_label ? ` • ${order.token_label}` : ''}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              Created {formatDateTime(order.created_at)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close order details"
            hitSlop={10}
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}>
            <Ionicons name="close" size={20} color={theme.text} />
          </Pressable>
        </View>

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            {/* Status & Quick Advance */}
            <Card elevated>
              <View style={styles.badgeRow}>
                <Badge label={statusMeta.label} tone={statusMeta.tone} dot />
                <Badge label={payMeta.label} tone={payMeta.tone} />
                {order.razorpay_payment_id ? (
                  <Badge label={`RZP: ${order.razorpay_payment_id}`} tone="info" />
                ) : null}
              </View>

              <View style={styles.actionRow}>
                {statusMeta.nextStatus && statusMeta.nextLabel ? (
                  <Button
                    title={statusMeta.nextLabel}
                    loading={busyAction === 'status'}
                    disabled={Boolean(busyAction)}
                    onPress={() =>
                      void handleStatusTransition(statusMeta.nextStatus as OrderStatus)
                    }
                    style={styles.flex}
                  />
                ) : null}
                {canStaffCancelOrder(order.status) ? (
                  <Button
                    title="Cancel Order"
                    variant="danger"
                    loading={busyAction === 'cancel'}
                    disabled={Boolean(busyAction)}
                    onPress={confirmCancel}
                  />
                ) : null}
              </View>
            </Card>

            {/* Items & Totals */}
            <Card>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Items ({order.items?.length ?? 0})
              </Text>
              {(order.items ?? []).length === 0 ? (
                <Text style={[styles.muted, { color: theme.textMuted }]}>
                  No item lines available.
                </Text>
              ) : (
                <View style={styles.itemsList}>
                  {(order.items ?? []).map((item) => (
                    <View
                      key={item.order_item_id}
                      style={[
                        styles.itemRow,
                        { borderBottomColor: theme.border },
                      ]}>
                      <View style={styles.itemLeft}>
                        <Text style={[styles.itemName, { color: theme.text }]}>
                          {item.quantity} × {item.item_name_snapshot}
                          {item.variant_snapshot ? ` (${item.variant_snapshot})` : ''}
                        </Text>
                        {item.addons?.length > 0 ? (
                          <Text style={[styles.itemMeta, { color: theme.textSecondary }]}>
                            +{' '}
                            {item.addons
                              .map(
                                (a) =>
                                  `${a.name_snapshot} (${formatCurrency(a.price_snapshot, currency)})`,
                              )
                              .join(', ')}
                          </Text>
                        ) : null}
                        {item.notes ? (
                          <Text style={[styles.itemNote, { color: theme.warning }]}>
                            Note: “{item.notes}”
                          </Text>
                        ) : null}
                      </View>
                      <Text style={[styles.itemPrice, { color: theme.text }]}>
                        {formatCurrency(item.line_total, currency)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              <View
                style={[
                  styles.totalsBox,
                  { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
                ]}>
                <TotalLine
                  label="Subtotal"
                  value={formatCurrency(order.subtotal, currency)}
                />
                {Number(order.discount_amount) > 0 ? (
                  <TotalLine
                    label={`Discount (${order.discount_code || 'PROMO'})`}
                    value={`-${formatCurrency(order.discount_amount, currency)}`}
                    accentColor={theme.success}
                  />
                ) : null}
                {Number(order.online_discount_amount) > 0 ? (
                  <TotalLine
                    label="Online Payment Incentive"
                    value={`-${formatCurrency(order.online_discount_amount, currency)}`}
                    accentColor={theme.success}
                  />
                ) : null}
                <TotalLine label="Tax" value={formatCurrency(order.tax, currency)} />
                <View style={[styles.grandRow, { borderTopColor: theme.borderStrong }]}>
                  <Text style={[styles.grandLabel, { color: theme.text }]}>Total</Text>
                  <Text style={[styles.grandValue, { color: theme.text }]}>
                    {formatCurrency(order.total, currency)}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Payment Settlement */}
            <Card>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Payment Settlement
              </Text>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Payment Status
              </Text>
              <ChipSelector
                value={paymentStatus}
                onChange={setPaymentStatus}
                options={[
                  { value: 'pending', label: 'Pending' },
                  { value: 'paid', label: 'Paid' },
                  { value: 'failed', label: 'Failed' },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Payment Method
              </Text>
              <ChipSelector
                value={paymentMethod}
                onChange={setPaymentMethod}
                options={PAYMENT_METHOD_OPTIONS.map((m) => ({
                  value: m.value,
                  label: m.label,
                }))}
              />

              <Button
                title="Update Payment"
                onPress={() => void handleSavePayment()}
                loading={busyAction === 'payment'}
                disabled={Boolean(busyAction)}
                fullWidth
              />
            </Card>

            {/* Guest & Table Details */}
            <Card>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Guest & Table Details
              </Text>
              <TextField
                label="Table Number"
                value={tableNo}
                onChangeText={setTableNo}
                placeholder="Counter"
              />
              <TextField
                label="Guest Name"
                value={customerName}
                onChangeText={setCustomerName}
                placeholder="Guest"
              />
              <TextField
                label="Guest Phone"
                value={customerPhone}
                onChangeText={setCustomerPhone}
                keyboardType="phone-pad"
                placeholder="Phone number"
              />
              <Button
                title="Save Guest Details"
                variant="secondary"
                onPress={() => void handleSaveGuestDetails()}
                loading={busyAction === 'details'}
                disabled={Boolean(busyAction)}
                fullWidth
              />
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function TotalLine({
  label,
  value,
  accentColor,
}: {
  label: string;
  value: string;
  accentColor?: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.totalLine}>
      <Text style={[styles.totalLabel, { color: accentColor ?? theme.textSecondary }]}>
        {label}
      </Text>
      <Text style={[styles.totalVal, { color: accentColor ?? theme.text }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    gap: Spacing.md,
  },
  topTitleWrap: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxl,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  muted: {
    fontSize: 13,
  },
  itemsList: {
    gap: Spacing.sm,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
  },
  itemLeft: {
    flex: 1,
    gap: 2,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '700',
  },
  itemMeta: {
    fontSize: 12,
  },
  itemNote: {
    fontSize: 12,
    fontWeight: '600',
    fontStyle: 'italic',
  },
  itemPrice: {
    fontSize: 14,
    fontWeight: '800',
  },
  totalsBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 6,
  },
  totalLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  totalVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  grandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: Spacing.sm,
    marginTop: 2,
  },
  grandLabel: {
    fontSize: 15,
    fontWeight: '800',
  },
  grandValue: {
    fontSize: 16,
    fontWeight: '900',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
});
