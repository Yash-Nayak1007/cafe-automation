import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { ApiClientError, foodCourtApi } from '@/api';
import {
  Button,
  Card,
  ColdStartBanner,
  EmptyState,
  HeaderBar,
  RazorpayCheckoutModal,
  type RazorpaySuccessResponse,
  ScreenContainer,
  TextField,
} from '@/components';
import {
  CartLineItemsSection,
  PaymentModeCard,
  QuoteBreakdownCard,
} from '@/components/checkout/CheckoutSections';
import { formatCurrency } from '@/constants/orders';
import type { CartItem } from '@/context/CartContext';
import { Spacing } from '@/constants/theme';
import { useCart } from '@/hooks/useCart';
import { useServerWaking } from '@/hooks/useServerWaking';
import { useTheme } from '@/hooks/useTheme';
import type {
  FoodCourtOrder,
  FoodCourtQuote,
  PaymentMode,
  RazorpayGatewayStatus,
  RazorpayPaymentData,
} from '@/types/api';

export default function FoodCourtCheckoutScreen() {
  const theme = useTheme();
  const router = useRouter();
  const serverWaking = useServerWaking();
  const { foodCourtId } = useLocalSearchParams<{ foodCourtId: string }>();
  const numericFcId = Number(foodCourtId);

  const {
    scope,
    items,
    tableNo,
    setTableNo,
    stallDiscountCodes,
    setStallDiscountCode,
    guestInfo,
    saveGuestInfo,
    updateQuantity,
    clearCart,
    recordRecentOrder,
  } = useCart();

  const matchingItems = useMemo(
    () => (scope?.type === 'foodcourt' && scope.id === numericFcId ? items : []),
    [items, numericFcId, scope],
  );

  const stallGroups = useMemo(() => {
    const map = new Map<number, { cafeId: number; cafeName: string; items: CartItem[] }>();
    for (const entry of matchingItems) {
      const existing = map.get(entry.cafeId);
      if (existing) {
        existing.items.push(entry);
      } else {
        map.set(entry.cafeId, {
          cafeId: entry.cafeId,
          cafeName: entry.cafeName,
          items: [entry],
        });
      }
    }
    return Array.from(map.values());
  }, [matchingItems]);

  const currency = scope?.currency || 'INR';

  const [customerName, setCustomerName] = useState(guestInfo.customerName);
  const [customerPhone, setCustomerPhone] = useState(guestInfo.customerPhone);
  const [promoDrafts, setPromoDrafts] = useState<Record<string, string>>(
    stallDiscountCodes,
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('online');

  const [gatewayStatus, setGatewayStatus] =
    useState<RazorpayGatewayStatus | null>(null);
  const [quote, setQuote] = useState<FoodCourtQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    phone?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [pendingFcOrder, setPendingFcOrder] = useState<FoodCourtOrder | null>(
    null,
  );
  const [razorpayData, setRazorpayData] = useState<RazorpayPaymentData | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    foodCourtApi
      .getRazorpayStatus()
      .then((res) => {
        if (active) setGatewayStatus(res.gateway);
      })
      .catch(() => {
        if (active) {
          setGatewayStatus({
            provider: 'razorpay',
            configured: false,
            mock_mode: false,
            live_checkout_ready: false,
            environment: 'unconfigured',
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const stallsPayload = useMemo(
    () =>
      stallGroups.map((group) => ({
        cafe_id: group.cafeId,
        discount_code: stallDiscountCodes[String(group.cafeId)] || null,
        items: group.items.map((entry) => ({
          item_id: entry.itemId,
          variant_id: entry.variantId,
          addon_ids: entry.addons.map((a) => a.addon_id),
          quantity: entry.quantity,
          notes: entry.notes,
        })),
      })),
    [stallDiscountCodes, stallGroups],
  );

  const refreshQuote = useCallback(async () => {
    if (!Number.isInteger(numericFcId) || stallsPayload.length === 0) {
      setQuote(null);
      return;
    }

    setQuoteLoading(true);
    setQuoteError(null);

    try {
      const res = await foodCourtApi.quoteOrder(numericFcId, {
        stalls: stallsPayload,
        payment_mode: paymentMode,
      });
      setQuote(res.quote);
    } catch (err) {
      setQuote(null);
      setQuoteError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to calculate food court quote.',
      );
    } finally {
      setQuoteLoading(false);
    }
  }, [numericFcId, paymentMode, stallsPayload]);

  useEffect(() => {
    void refreshQuote();
  }, [refreshQuote]);

  const goToFcTracker = useCallback(
    (fcOrderId: number) => {
      router.replace({
        pathname: '/foodcourt/[foodCourtId]/order/[fcOrderId]',
        params: {
          foodCourtId: String(numericFcId),
          fcOrderId: String(fcOrderId),
        },
      });
    },
    [numericFcId, router],
  );

  const handlePlaceOrder = async () => {
    const errors: { name?: string; phone?: string } = {};
    if (!customerName.trim()) {
      errors.name = 'Please enter your name.';
    }
    if (!customerPhone.trim()) {
      errors.phone = 'Please enter your phone number.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setSubmitting(true);

    try {
      saveGuestInfo({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
      });

      const createdRes = await foodCourtApi.createOrder(numericFcId, {
        table_no: tableNo.trim() || null,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        payment_mode: paymentMode,
        payment_method: paymentMode === 'online' ? 'razorpay' : 'counter',
        stalls: stallsPayload,
      });

      const created = createdRes.food_court_order;
      recordRecentOrder({
        kind: 'foodcourt',
        outletId: numericFcId,
        orderId: created.fc_order_id,
        outletName: created.food_court_name || scope?.name || `Food Court #${numericFcId}`,
        tokenLabel: null,
        total: created.total,
        currency,
        status: created.status,
        createdAt: created.created_at || new Date().toISOString(),
      });
      clearCart();

      if (paymentMode === 'counter') {
        goToFcTracker(created.fc_order_id);
        return;
      }

      if (!gatewayStatus?.configured) {
        Alert.alert(
          'Online Gateway Not Configured',
          'Your multi-stall order was created. Open the tracker to view stall tokens or pay at counter.',
          [{ text: 'View Order', onPress: () => goToFcTracker(created.fc_order_id) }],
        );
        return;
      }

      const payRes = await foodCourtApi.createRazorpayOrder(
        numericFcId,
        created.fc_order_id,
      );
      if (payRes.payment.gateway_order?.mock_mode) {
        Alert.alert(
          'Gateway Running in Mock Mode',
          'Food court order created! Server Razorpay is in mock mode; track your tokens on the live order page.',
          [{ text: 'Open Tracker', onPress: () => goToFcTracker(created.fc_order_id) }],
        );
        return;
      }

      setPendingFcOrder(created);
      setRazorpayData(payRes.payment);
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to place food court order.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyPayment = async (resp: RazorpaySuccessResponse) => {
    if (!pendingFcOrder) return;
    try {
      const verifyRes = await foodCourtApi.verifyRazorpayPayment(numericFcId, {
        fc_order_id: pendingFcOrder.fc_order_id,
        razorpay_order_id: resp.razorpay_order_id,
        razorpay_payment_id: resp.razorpay_payment_id,
        razorpay_signature: resp.razorpay_signature,
      });
      const paid = verifyRes.food_court_order;
      setRazorpayData(null);
      goToFcTracker(paid.fc_order_id);
    } catch (err) {
      setRazorpayData(null);
      Alert.alert(
        'Payment Verification Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Could not verify payment.',
        [{ text: 'Open Order', onPress: () => goToFcTracker(pendingFcOrder.fc_order_id) }],
      );
    }
  };

  const handlePaymentFailure = async (reason: string) => {
    if (!pendingFcOrder) return;
    try {
      await foodCourtApi.recordRazorpayFailure(numericFcId, {
        fc_order_id: pendingFcOrder.fc_order_id,
        razorpay_order_id: razorpayData?.razorpay_order_id,
        reason,
      });
    } catch {
      // Non-fatal
    }
    setRazorpayData(null);
    Alert.alert('Payment Failed', reason, [
      { text: 'Track Order', onPress: () => goToFcTracker(pendingFcOrder.fc_order_id) },
    ]);
  };

  if (matchingItems.length === 0 && !razorpayData) {
    return (
      <ScreenContainer scroll edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title="Food Court Checkout" showBack />
        <EmptyState
          icon="cart-outline"
          title="Your food court cart is empty"
          description="Add items from one or more stalls before placing your combined order."
          actionLabel="Back to Stalls"
          onAction={() => router.back()}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll edges={['top', 'left', 'right', 'bottom']}>
      <HeaderBar
        title="Food Court Checkout"
        subtitle={`${stallGroups.length} stall(s) • ${scope?.name || ''}`}
        showBack
      />

      <ColdStartBanner visible={serverWaking} />

      {stallGroups.map((group) => {
        const key = String(group.cafeId);
        const draft = promoDrafts[key] ?? '';
        return (
          <View key={group.cafeId} style={styles.stallWrap}>
            <CartLineItemsSection
              title={group.cafeName}
              items={group.items}
              currency={currency}
              onUpdateQty={updateQuantity}
            />
            <Card elevated>
              <Text style={[styles.promoLabel, { color: theme.textSecondary }]}>
                Promo Code for {group.cafeName} (Optional)
              </Text>
              <View style={styles.promoRow}>
                <View style={styles.flex}>
                  <TextField
                    value={draft}
                    onChangeText={(txt) =>
                      setPromoDrafts((prev) => ({ ...prev, [key]: txt }))
                    }
                    placeholder="Stall discount code"
                    autoCapitalize="characters"
                  />
                </View>
                <Button
                  title="Apply"
                  size="sm"
                  variant="outline"
                  onPress={() => setStallDiscountCode(group.cafeId, draft)}
                />
              </View>
            </Card>
          </View>
        );
      })}

      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Guest & Table Details
        </Text>
        <TextField
          label="Your Name *"
          value={customerName}
          onChangeText={setCustomerName}
          placeholder="Full name"
          error={fieldErrors.name}
        />
        <TextField
          label="Phone Number *"
          value={customerPhone}
          onChangeText={setCustomerPhone}
          placeholder="e.g. 9876543210"
          keyboardType="phone-pad"
          error={fieldErrors.phone}
        />
        <TextField
          label="Food Court Table Number (Optional)"
          value={tableNo}
          onChangeText={setTableNo}
          placeholder="e.g. A4"
        />
      </Card>

      <PaymentModeCard
        paymentMode={paymentMode}
        onChangeMode={setPaymentMode}
        onlineTotal={quote?.online_total}
        counterTotal={quote?.counter_total}
        onlineSavings={quote?.online_savings ?? 0}
        currency={currency}
        gatewayStatus={gatewayStatus}
      />

      <QuoteBreakdownCard
        currency={currency}
        subtotal={quote?.subtotal ?? 0}
        discountAmount={quote?.discount_amount ?? 0}
        onlineDiscountAmount={quote?.online_discount_amount ?? 0}
        tax={quote?.tax ?? 0}
        total={quote?.total ?? 0}
        loading={quoteLoading}
        error={quoteError}
      />

      {submitError ? (
        <View
          style={[
            styles.errBanner,
            { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
          ]}>
          <Text style={[styles.errText, { color: theme.danger }]}>
            {submitError}
          </Text>
        </View>
      ) : null}

      <Button
        title={
          quote
            ? `Place Combined Order • ${formatCurrency(quote.total, currency)}`
            : 'Place Combined Order'
        }
        size="lg"
        loading={submitting}
        disabled={quoteLoading || Boolean(quoteError) || !quote}
        onPress={() => void handlePlaceOrder()}
        fullWidth
      />

      <RazorpayCheckoutModal
        visible={Boolean(razorpayData && pendingFcOrder)}
        payment={razorpayData}
        merchantName={scope?.name || 'Food Court'}
        description={
          pendingFcOrder
            ? `Order #FC-${pendingFcOrder.fc_order_id}`
            : 'Food Court Order'
        }
        prefill={{
          name: customerName.trim(),
          contact: customerPhone.trim(),
        }}
        onVerify={handleVerifyPayment}
        onFailure={handlePaymentFailure}
        onDismiss={() => {
          const targetId = pendingFcOrder?.fc_order_id;
          setRazorpayData(null);
          if (targetId) {
            goToFcTracker(targetId);
          }
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  stallWrap: {
    gap: Spacing.sm,
  },
  promoLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  promoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  flex: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  errBanner: {
    borderRadius: 12,
    borderWidth: 1,
    padding: Spacing.md,
  },
  errText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
