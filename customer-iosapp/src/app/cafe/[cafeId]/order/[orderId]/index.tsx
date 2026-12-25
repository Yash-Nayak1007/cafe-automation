import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { ApiClientError, customerApi } from '@/api';
import {
  Badge,
  Button,
  Card,
  ColdStartBanner,
  ErrorState,
  HeaderBar,
  LoadingState,
  OrderItemsReceiptSection,
  RazorpayCheckoutModal,
  type RazorpaySuccessResponse,
  ScreenContainer,
  StatusStepper,
} from '@/components';
import { ORDER_POLL_INTERVAL_MS } from '@/constants/config';
import {
  canCustomerCancelOrder,
  formatCurrency,
  formatTime,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useCart } from '@/hooks/useCart';
import { useNotifications } from '@/hooks/useNotifications';
import { usePolling } from '@/hooks/usePolling';
import { useServerWaking } from '@/hooks/useServerWaking';
import { useTheme } from '@/hooks/useTheme';
import type {
  Order,
  OrderStatus,
  PublicCafe,
  RazorpayGatewayStatus,
  RazorpayPaymentData,
} from '@/types/api';

export default function CafeOrderTrackingScreen() {
  const theme = useTheme();
  const router = useRouter();
  const serverWaking = useServerWaking();
  const { cafeId, orderId } = useLocalSearchParams<{
    cafeId: string;
    orderId: string;
  }>();

  const numericCafeId = Number(cafeId);
  const numericOrderId = Number(orderId);

  const { recordRecentOrder } = useCart();
  const { notifyOrderReady } = useNotifications();

  const [cafe, setCafe] = useState<PublicCafe | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [gatewayStatus, setGatewayStatus] =
    useState<RazorpayGatewayStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [payingOnline, setPayingOnline] = useState(false);
  const [razorpayData, setRazorpayData] = useState<RazorpayPaymentData | null>(
    null,
  );

  const prevStatusRef = useRef<OrderStatus | null>(null);

  useEffect(() => {
    let active = true;
    customerApi
      .getRazorpayStatus()
      .then((res) => {
        if (active) setGatewayStatus(res.gateway);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const fetchOrder = useCallback(async () => {
    if (!Number.isInteger(numericCafeId) || !Number.isInteger(numericOrderId)) {
      setError('Invalid order link.');
      setLoading(false);
      return;
    }

    try {
      const [orderRes, cafeRes] = await Promise.all([
        customerApi.getOrder(numericCafeId, numericOrderId),
        cafe
          ? Promise.resolve({ cafe })
          : customerApi.getCafe(numericCafeId).catch(() => null),
      ]);
      const nextOrder = orderRes.order;
      const nextCafe = cafeRes?.cafe ?? cafe;

      if (nextCafe) {
        setCafe(nextCafe);
      }
      setOrder(nextOrder);
      setError(null);

      recordRecentOrder({
        kind: nextCafe?.outlet_type === 'stall' ? 'stall' : 'cafe',
        outletId: numericCafeId,
        orderId: nextOrder.order_id,
        outletName: nextCafe?.name || `Cafe #${numericCafeId}`,
        tokenLabel: nextOrder.token_label,
        pickupCode: nextOrder.pickup_code ?? null,
        total: nextOrder.total,
        currency: nextCafe?.currency || 'INR',
        status: nextOrder.status,
        createdAt: nextOrder.created_at || new Date().toISOString(),
      });

      const prev = prevStatusRef.current;
      prevStatusRef.current = nextOrder.status;
      if (prev && prev !== 'ready' && nextOrder.status === 'ready') {
        const ref = nextOrder.token_label
          ? `Token ${nextOrder.token_label}`
          : `Order #${nextOrder.order_id}`;
        const pinPart = nextOrder.pickup_code
          ? ` • Pickup PIN ${nextOrder.pickup_code}`
          : '';
        void notifyOrderReady({
          uniqueKey: `cafe-order-ready:${nextOrder.order_id}`,
          title: 'Your Order is Ready!',
          subtitle: nextCafe?.name || 'BiteByte',
          body: `${ref} is ready for pickup${pinPart}.`,
          route: `/cafe/${numericCafeId}/order/${nextOrder.order_id}`,
        });
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to refresh order status.',
      );
    } finally {
      setLoading(false);
    }
  }, [cafe, notifyOrderReady, numericCafeId, numericOrderId, recordRecentOrder]);

  const isTerminal =
    order?.status === 'served' || order?.status === 'cancelled';

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(
    fetchOrder,
    ORDER_POLL_INTERVAL_MS,
    { enabled: !isTerminal, immediate: true },
  );

  const handleCancelOrder = () => {
    if (!order) return;
    Alert.alert(
      'Cancel Order?',
      'Your order has not started preparing yet. Cancel this order?',
      [
        { text: 'Keep Order', style: 'cancel' },
        {
          text: 'Cancel Order',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setCancelling(true);
              try {
                const res = await customerApi.cancelOrder(
                  numericCafeId,
                  order.order_id,
                );
                setOrder(res.order);
                await fetchOrder();
              } catch (err) {
                Alert.alert(
                  'Cancel Failed',
                  err instanceof ApiClientError
                    ? err.message
                    : 'Unable to cancel order.',
                );
              } finally {
                setCancelling(false);
              }
            })();
          },
        },
      ],
    );
  };

  const handleStartOnlinePay = async () => {
    if (!order) return;
    setPayingOnline(true);
    try {
      const res = await customerApi.createRazorpayOrder(
        numericCafeId,
        order.order_id,
      );
      if (res.payment.gateway_order?.mock_mode) {
        Alert.alert(
          'Server Mock Mode',
          'Razorpay is running in mock mode on the backend. Please pay at the counter or enable live test keys on the backend.',
        );
        return;
      }
      setRazorpayData(res.payment);
    } catch (err) {
      Alert.alert(
        'Payment Unavailable',
        err instanceof ApiClientError
          ? err.message
          : 'Unable to initiate online checkout.',
      );
    } finally {
      setPayingOnline(false);
    }
  };

  const handleVerifyPayment = async (resp: RazorpaySuccessResponse) => {
    if (!order) return;
    try {
      const verified = await customerApi.verifyRazorpayPayment(numericCafeId, {
        order_id: order.order_id,
        razorpay_order_id: resp.razorpay_order_id,
        razorpay_payment_id: resp.razorpay_payment_id,
        razorpay_signature: resp.razorpay_signature,
      });
      setOrder(verified.order);
      setRazorpayData(null);
      Alert.alert('Payment Confirmed', 'Your online payment was verified.');
    } catch (err) {
      setRazorpayData(null);
      Alert.alert(
        'Verification Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Unable to verify Razorpay payment.',
      );
    }
  };

  const handlePaymentFailure = async (reason: string) => {
    if (!order) return;
    try {
      const res = await customerApi.recordRazorpayFailure(numericCafeId, {
        order_id: order.order_id,
        razorpay_order_id: razorpayData?.razorpay_order_id,
        reason,
      });
      setOrder(res.order);
    } catch {
      // Non-fatal
    }
    setRazorpayData(null);
    Alert.alert('Payment Failed', reason);
  };

  if (loading && !order) {
    return (
      <ScreenContainer edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title={`Order #${orderId}`} showBack />
        <LoadingState
          message="Loading live order tracker…"
          serverWaking={serverWaking}
        />
      </ScreenContainer>
    );
  }

  if (error && !order) {
    return (
      <ScreenContainer scroll edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title={`Order #${orderId}`} showBack />
        <ErrorState
          title="Order Not Found"
          message={error}
          onRetry={() => void refreshNow()}
        />
      </ScreenContainer>
    );
  }

  if (!order) return null;

  const currency = cafe?.currency || 'INR';
  const statusMeta = ORDER_STATUS_META[order.status] ?? ORDER_STATUS_META.pending;
  const payMeta =
    PAYMENT_STATUS_META[order.payment_status] ?? PAYMENT_STATUS_META.pending;

  return (
    <ScreenContainer
      scroll
      edges={['top', 'left', 'right', 'bottom']}
      refreshing={isRefreshing}
      onRefresh={() => void refreshNow()}>
      <HeaderBar
        title={`Order #${order.order_id}`}
        subtitle={cafe?.name || `Cafe #${numericCafeId}`}
        showBack
      />

      <ColdStartBanner visible={serverWaking} />

      {order.status === 'ready' ? (
        <View
          style={[
            styles.readyBanner,
            { backgroundColor: theme.successSoft, borderColor: theme.success },
          ]}>
          <Ionicons name="checkmark-circle" size={24} color={theme.success} />
          <View style={styles.flex}>
            <Text style={[styles.readyTitle, { color: theme.success }]}>
              Your Order is Ready for Pickup!
            </Text>
            <Text style={[styles.readySub, { color: theme.text }]}>
              Head to the counter
              {order.token_label ? ` with Token ${order.token_label}` : ''}
              {order.pickup_code ? ` • PIN ${order.pickup_code}` : ''}.
            </Text>
          </View>
        </View>
      ) : null}

      <Card>
        <View style={styles.topRow}>
          <Badge label={statusMeta.label} tone={statusMeta.tone} dot />
          <Badge label={payMeta.label} tone={payMeta.tone} />
        </View>

        <View style={styles.tokenGrid}>
          {order.token_label ? (
            <View
              style={[
                styles.highlightBox,
                {
                  backgroundColor: theme.primarySoft,
                  borderColor: theme.border,
                },
              ]}>
              <Text style={[styles.boxLabel, { color: theme.textSecondary }]}>
                Token Number
              </Text>
              <Text style={[styles.boxValue, { color: theme.primary }]}>
                {order.token_label}
              </Text>
            </View>
          ) : null}

          {order.pickup_code ? (
            <View
              style={[
                styles.highlightBox,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
              ]}>
              <Text style={[styles.boxLabel, { color: theme.textSecondary }]}>
                Pickup PIN
              </Text>
              <Text style={[styles.boxValue, { color: theme.text }]}>
                {order.pickup_code}
              </Text>
            </View>
          ) : null}
        </View>

        <StatusStepper status={order.status} />

        <Text style={[styles.syncLine, { color: theme.textMuted }]}>
          {isTerminal
            ? 'Final status reached'
            : `Live updates every 6s${lastUpdated ? ` • Synced ${formatTime(lastUpdated.toISOString())}` : ''}`}
        </Text>
      </Card>

      {order.items && order.items.length > 0 ? (
        <OrderItemsReceiptSection
          title={`Items • Total ${formatCurrency(order.total, currency)}`}
          items={order.items}
          currency={currency}
        />
      ) : null}

      <View style={styles.actionsCol}>
        {order.payment_status !== 'paid' &&
        order.status !== 'cancelled' &&
        gatewayStatus?.configured ? (
          <Button
            title={`Pay Online Now • ${formatCurrency(order.total, currency)}`}
            loading={payingOnline}
            onPress={() => void handleStartOnlinePay()}
            leftIcon={<Ionicons name="card-outline" size={18} color="#FFFFFF" />}
            fullWidth
          />
        ) : null}

        <Button
          title="View Bill & Print PDF"
          variant="outline"
          onPress={() =>
            router.push({
              pathname: '/cafe/[cafeId]/order/[orderId]/bill',
              params: {
                cafeId: String(numericCafeId),
                orderId: String(order.order_id),
              },
            })
          }
          leftIcon={
            <Ionicons name="document-text-outline" size={18} color={theme.primary} />
          }
          fullWidth
        />

        {canCustomerCancelOrder(order.status) ? (
          <Button
            title="Cancel Pending Order"
            variant="danger"
            loading={cancelling}
            onPress={handleCancelOrder}
            fullWidth
          />
        ) : null}

        <Button
          title="Back to Menu"
          variant="secondary"
          onPress={() =>
            router.push({
              pathname: '/cafe/[cafeId]',
              params: { cafeId: String(numericCafeId) },
            })
          }
          fullWidth
        />
      </View>

      <RazorpayCheckoutModal
        visible={Boolean(razorpayData)}
        payment={razorpayData}
        merchantName={cafe?.name || 'BiteByte Cafe'}
        description={`Order #${order.order_id}`}
        prefill={{
          name: order.customer_name || undefined,
          contact: order.customer_phone || undefined,
        }}
        onVerify={handleVerifyPayment}
        onFailure={handlePaymentFailure}
        onDismiss={() => setRazorpayData(null)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  readyBanner: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  flex: {
    flex: 1,
    gap: 2,
  },
  readyTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  readySub: {
    fontSize: 13,
    fontWeight: '600',
  },
  topRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  tokenGrid: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  highlightBox: {
    flex: 1,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  boxLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  boxValue: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 1,
  },
  syncLine: {
    fontSize: 12,
    fontWeight: '500',
  },
  actionsCol: {
    gap: Spacing.sm,
    paddingBottom: Spacing.xl,
  },
});
