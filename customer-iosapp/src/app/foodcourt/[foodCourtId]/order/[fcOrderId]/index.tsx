import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { ApiClientError, foodCourtApi } from '@/api';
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
  FoodCourtOrder,
  OrderStatus,
  RazorpayGatewayStatus,
  RazorpayPaymentData,
} from '@/types/api';

export default function FoodCourtOrderTrackingScreen() {
  const theme = useTheme();
  const router = useRouter();
  const serverWaking = useServerWaking();
  const { foodCourtId, fcOrderId } = useLocalSearchParams<{
    foodCourtId: string;
    fcOrderId: string;
  }>();

  const numericFcId = Number(foodCourtId);
  const numericFcOrderId = Number(fcOrderId);

  const { recordRecentOrder } = useCart();
  const { notifyOrderReady } = useNotifications();

  const [fcOrder, setFcOrder] = useState<FoodCourtOrder | null>(null);
  const [gatewayStatus, setGatewayStatus] =
    useState<RazorpayGatewayStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busySubId, setBusySubId] = useState<number | null>(null);
  const [cancellingAll, setCancellingAll] = useState(false);
  const [payingOnline, setPayingOnline] = useState(false);
  const [razorpayData, setRazorpayData] = useState<RazorpayPaymentData | null>(
    null,
  );

  const prevSubStatusesRef = useRef<Record<number, OrderStatus> | null>(null);

  useEffect(() => {
    let active = true;
    foodCourtApi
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
    if (!Number.isInteger(numericFcId) || !Number.isInteger(numericFcOrderId)) {
      setError('Invalid food court order link.');
      setLoading(false);
      return;
    }

    try {
      const res = await foodCourtApi.getOrder(numericFcId, numericFcOrderId);
      const next = res.food_court_order;
      setFcOrder(next);
      setError(null);

      const defaultCurrency = next.sub_orders?.[0]?.currency || 'INR';
      recordRecentOrder({
        kind: 'foodcourt',
        outletId: numericFcId,
        orderId: next.fc_order_id,
        outletName: next.food_court_name || `Food Court #${numericFcId}`,
        tokenLabel: null,
        total: next.total,
        currency: defaultCurrency,
        status: next.status,
        createdAt: next.created_at || new Date().toISOString(),
      });

      const prevMap = prevSubStatusesRef.current;
      const nextMap: Record<number, OrderStatus> = {};
      for (const sub of next.sub_orders ?? []) {
        nextMap[sub.order_id] = sub.status;
        if (prevMap && prevMap[sub.order_id] && prevMap[sub.order_id] !== 'ready' && sub.status === 'ready') {
          const ref = sub.token_label ? `Token ${sub.token_label}` : `#${sub.order_id}`;
          const pinPart = sub.pickup_code ? ` • PIN ${sub.pickup_code}` : '';
          void notifyOrderReady({
            uniqueKey: `fc-sub-ready:${sub.order_id}`,
            title: `${sub.cafe_name} is Ready!`,
            subtitle: next.food_court_name || 'Food Court',
            body: `${ref} is ready for pickup${pinPart}.`,
            route: `/foodcourt/${numericFcId}/order/${next.fc_order_id}`,
          });
        }
      }
      prevSubStatusesRef.current = nextMap;
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load food court order status.',
      );
    } finally {
      setLoading(false);
    }
  }, [notifyOrderReady, numericFcId, numericFcOrderId, recordRecentOrder]);

  const isTerminal =
    fcOrder?.status === 'served' || fcOrder?.status === 'cancelled';

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(
    fetchOrder,
    ORDER_POLL_INTERVAL_MS,
    { enabled: !isTerminal, immediate: true },
  );

  const handleCancelSubOrder = (orderId: number, stallName: string) => {
    Alert.alert(
      `Cancel ${stallName} Order?`,
      'Cancel this pending stall portion while keeping any others active?',
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Cancel Stall Order',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusySubId(orderId);
              try {
                const res = await foodCourtApi.cancelStallOrder(
                  numericFcId,
                  numericFcOrderId,
                  orderId,
                );
                setFcOrder(res.food_court_order);
              } catch (err) {
                Alert.alert(
                  'Cancel Failed',
                  err instanceof ApiClientError
                    ? err.message
                    : 'Unable to cancel stall order.',
                );
              } finally {
                setBusySubId(null);
              }
            })();
          },
        },
      ],
    );
  };

  const handleCancelPending = () => {
    Alert.alert(
      'Cancel Pending Stalls?',
      'All pending stall sub-orders that have not started preparing will be cancelled.',
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Cancel Pending',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setCancellingAll(true);
              try {
                const res = await foodCourtApi.cancelOrder(
                  numericFcId,
                  numericFcOrderId,
                );
                setFcOrder(res.food_court_order);
              } catch (err) {
                Alert.alert(
                  'Cancel Failed',
                  err instanceof ApiClientError
                    ? err.message
                    : 'Unable to cancel pending orders.',
                );
              } finally {
                setCancellingAll(false);
              }
            })();
          },
        },
      ],
    );
  };

  const handleStartOnlinePay = async () => {
    if (!fcOrder) return;
    setPayingOnline(true);
    try {
      const res = await foodCourtApi.createRazorpayOrder(
        numericFcId,
        fcOrder.fc_order_id,
      );
      if (res.payment.gateway_order?.mock_mode) {
        Alert.alert(
          'Server Mock Mode',
          'Razorpay is running in mock mode on the backend.',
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
    if (!fcOrder) return;
    try {
      const res = await foodCourtApi.verifyRazorpayPayment(numericFcId, {
        fc_order_id: fcOrder.fc_order_id,
        razorpay_order_id: resp.razorpay_order_id,
        razorpay_payment_id: resp.razorpay_payment_id,
        razorpay_signature: resp.razorpay_signature,
      });
      setFcOrder(res.food_court_order);
      setRazorpayData(null);
      Alert.alert('Payment Confirmed', 'Your combined order is now paid.');
    } catch (err) {
      setRazorpayData(null);
      Alert.alert(
        'Verification Failed',
        err instanceof ApiClientError ? err.message : 'Unable to verify payment.',
      );
    }
  };

  const handlePaymentFailure = async (reason: string) => {
    if (!fcOrder) return;
    try {
      const res = await foodCourtApi.recordRazorpayFailure(numericFcId, {
        fc_order_id: fcOrder.fc_order_id,
        razorpay_order_id: razorpayData?.razorpay_order_id,
        reason,
      });
      setFcOrder(res.food_court_order);
    } catch {
      // Non-fatal
    }
    setRazorpayData(null);
    Alert.alert('Payment Failed', reason);
  };

  if (loading && !fcOrder) {
    return (
      <ScreenContainer edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title={`Order #FC-${fcOrderId}`} showBack />
        <LoadingState
          message="Loading multi-stall tracker…"
          serverWaking={serverWaking}
        />
      </ScreenContainer>
    );
  }

  if (error && !fcOrder) {
    return (
      <ScreenContainer scroll edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title={`Order #FC-${fcOrderId}`} showBack />
        <ErrorState
          title="Food Court Order Unavailable"
          message={error}
          onRetry={() => void refreshNow()}
        />
      </ScreenContainer>
    );
  }

  if (!fcOrder) return null;

  const currency = fcOrder.sub_orders?.[0]?.currency || 'INR';
  const statusMeta =
    ORDER_STATUS_META[fcOrder.status] ?? ORDER_STATUS_META.pending;
  const payMeta =
    PAYMENT_STATUS_META[fcOrder.payment_status] ?? PAYMENT_STATUS_META.pending;
  const hasAnyPending = (fcOrder.sub_orders ?? []).some((s) =>
    canCustomerCancelOrder(s.status),
  );

  return (
    <ScreenContainer
      scroll
      edges={['top', 'left', 'right', 'bottom']}
      refreshing={isRefreshing}
      onRefresh={() => void refreshNow()}>
      <HeaderBar
        title={`Order #FC-${fcOrder.fc_order_id}`}
        subtitle={fcOrder.food_court_name || 'Food Court'}
        showBack
      />

      <ColdStartBanner visible={serverWaking} />

      {(fcOrder.ready_stalls?.length ?? 0) > 0 ? (
        <View
          style={[
            styles.readyBanner,
            { backgroundColor: theme.successSoft, borderColor: theme.success },
          ]}>
          <Ionicons name="checkmark-circle" size={24} color={theme.success} />
          <View style={styles.flex}>
            <Text style={[styles.readyTitle, { color: theme.success }]}>
              Ready at {fcOrder.ready_stalls.length} Stall(s)!
            </Text>
            <Text style={[styles.readySub, { color: theme.text }]}>
              {fcOrder.ready_stalls
                .map((s) => `${s.cafe_name} (${s.token_label || `#${s.order_id}`})`)
                .join(', ')}
            </Text>
          </View>
        </View>
      ) : null}

      <Card>
        <View style={styles.topRow}>
          <Badge label={statusMeta.label} tone={statusMeta.tone} dot />
          <Badge label={payMeta.label} tone={payMeta.tone} />
          {fcOrder.table_no ? (
            <Badge label={`Table ${fcOrder.table_no}`} tone="neutral" />
          ) : null}
        </View>

        <Text style={[styles.totalText, { color: theme.text }]}>
          Combined Total: {formatCurrency(fcOrder.total, currency)}
        </Text>

        <Text style={[styles.syncLine, { color: theme.textMuted }]}>
          {isTerminal
            ? 'All stall orders finished'
            : `Polling stall counters every 6s${lastUpdated ? ` • Synced ${formatTime(lastUpdated.toISOString())}` : ''}`}
        </Text>
      </Card>

      {(fcOrder.sub_orders ?? []).map((sub) => {
        const subMeta = ORDER_STATUS_META[sub.status] ?? ORDER_STATUS_META.pending;
        return (
          <Card key={sub.order_id}>
            <View style={styles.subTop}>
              <View style={styles.flex}>
                <Text style={[styles.stallTitle, { color: theme.text }]}>
                  {sub.cafe_name}
                </Text>
                <Text style={[styles.subId, { color: theme.textSecondary }]}>
                  Stall Ticket #{sub.order_id} •{' '}
                  {formatCurrency(sub.total, sub.currency || currency)}
                </Text>
              </View>
              <Badge label={subMeta.label} tone={subMeta.tone} dot />
            </View>

            <View style={styles.tokenGrid}>
              {sub.token_label ? (
                <View
                  style={[
                    styles.tokenBox,
                    {
                      backgroundColor: theme.primarySoft,
                      borderColor: theme.border,
                    },
                  ]}>
                  <Text style={[styles.boxLabel, { color: theme.textSecondary }]}>
                    Token
                  </Text>
                  <Text style={[styles.boxValue, { color: theme.primary }]}>
                    {sub.token_label}
                  </Text>
                </View>
              ) : null}

              {sub.pickup_code ? (
                <View
                  style={[
                    styles.tokenBox,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}>
                  <Text style={[styles.boxLabel, { color: theme.textSecondary }]}>
                    Pickup PIN
                  </Text>
                  <Text style={[styles.boxValue, { color: theme.text }]}>
                    {sub.pickup_code}
                  </Text>
                </View>
              ) : null}
            </View>

            <StatusStepper status={sub.status} />

            {sub.items && sub.items.length > 0 ? (
              <OrderItemsReceiptSection
                items={sub.items}
                currency={sub.currency || currency}
              />
            ) : null}

            {canCustomerCancelOrder(sub.status) ? (
              <Button
                title={`Cancel ${sub.cafe_name}`}
                size="sm"
                variant="danger"
                loading={busySubId === sub.order_id}
                onPress={() => handleCancelSubOrder(sub.order_id, sub.cafe_name)}
                fullWidth
              />
            ) : null}
          </Card>
        );
      })}

      <View style={styles.actionsCol}>
        {fcOrder.payment_status !== 'paid' &&
        fcOrder.status !== 'cancelled' &&
        gatewayStatus?.configured ? (
          <Button
            title={`Pay Combined Bill • ${formatCurrency(fcOrder.total, currency)}`}
            loading={payingOnline}
            onPress={() => void handleStartOnlinePay()}
            leftIcon={<Ionicons name="card-outline" size={18} color="#FFFFFF" />}
            fullWidth
          />
        ) : null}

        <Button
          title="View Combined Bill & Print PDF"
          variant="outline"
          onPress={() =>
            router.push({
              pathname: '/foodcourt/[foodCourtId]/order/[fcOrderId]/bill',
              params: {
                foodCourtId: String(numericFcId),
                fcOrderId: String(fcOrder.fc_order_id),
              },
            })
          }
          leftIcon={
            <Ionicons name="document-text-outline" size={18} color={theme.primary} />
          }
          fullWidth
        />

        {hasAnyPending ? (
          <Button
            title="Cancel All Pending Stalls"
            variant="danger"
            loading={cancellingAll}
            onPress={handleCancelPending}
            fullWidth
          />
        ) : null}

        <Button
          title="Open Food Court Ready TV"
          variant="secondary"
          onPress={() =>
            router.push({
              pathname: '/foodcourt/[foodCourtId]/display',
              params: { foodCourtId: String(numericFcId) },
            })
          }
          fullWidth
        />
      </View>

      <RazorpayCheckoutModal
        visible={Boolean(razorpayData)}
        payment={razorpayData}
        merchantName={fcOrder.food_court_name || 'Food Court'}
        description={`Order #FC-${fcOrder.fc_order_id}`}
        prefill={{
          name: fcOrder.customer_name || undefined,
          contact: fcOrder.customer_phone || undefined,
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
  totalText: {
    fontSize: 17,
    fontWeight: '800',
  },
  syncLine: {
    fontSize: 12,
    fontWeight: '500',
  },
  subTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  stallTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  subId: {
    fontSize: 12,
    fontWeight: '600',
  },
  tokenGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  tokenBox: {
    flex: 1,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    alignItems: 'center',
    gap: 2,
  },
  boxLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  boxValue: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 1,
  },
  actionsCol: {
    gap: Spacing.sm,
    paddingBottom: Spacing.xl,
  },
});
