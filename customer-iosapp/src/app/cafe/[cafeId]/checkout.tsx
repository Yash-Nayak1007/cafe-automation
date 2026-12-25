import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { ApiClientError, customerApi } from '@/api';
import {
  Badge,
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
import { Spacing } from '@/constants/theme';
import { useCart } from '@/hooks/useCart';
import { useServerWaking } from '@/hooks/useServerWaking';
import { useTheme } from '@/hooks/useTheme';
import type {
  Order,
  OrderQuote,
  PaymentMode,
  RazorpayGatewayStatus,
  RazorpayPaymentData,
} from '@/types/api';

export default function CafeCheckoutScreen() {
  const theme = useTheme();
  const router = useRouter();
  const serverWaking = useServerWaking();
  const { cafeId } = useLocalSearchParams<{ cafeId: string }>();
  const numericCafeId = Number(cafeId);

  const {
    scope,
    items,
    tableNo,
    setTableNo,
    discountCode,
    setDiscountCode,
    guestInfo,
    saveGuestInfo,
    updateQuantity,
    clearCart,
    recordRecentOrder,
  } = useCart();

  const matchingItems = useMemo(
    () =>
      scope?.type === 'cafe' && scope.id === numericCafeId
        ? items.filter((item) => item.cafeId === numericCafeId)
        : [],
    [items, numericCafeId, scope],
  );

  const currency = scope?.currency || 'INR';

  const [customerName, setCustomerName] = useState(guestInfo.customerName);
  const [customerPhone, setCustomerPhone] = useState(guestInfo.customerPhone);
  const [promoInput, setPromoInput] = useState(discountCode);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('online');

  const [gatewayStatus, setGatewayStatus] =
    useState<RazorpayGatewayStatus | null>(null);
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    phone?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const [razorpayData, setRazorpayData] = useState<RazorpayPaymentData | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    customerApi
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

  const refreshQuote = useCallback(async () => {
    if (!Number.isInteger(numericCafeId) || matchingItems.length === 0) {
      setQuote(null);
      return;
    }

    setQuoteLoading(true);
    setQuoteError(null);

    try {
      const res = await customerApi.quoteOrder(numericCafeId, {
        items: matchingItems.map((entry) => ({
          item_id: entry.itemId,
          variant_id: entry.variantId,
          addon_ids: entry.addons.map((a) => a.addon_id),
          quantity: entry.quantity,
          notes: entry.notes,
        })),
        discount_code: discountCode || null,
        payment_mode: paymentMode,
      });
      setQuote(res.quote);
    } catch (err) {
      setQuote(null);
      setQuoteError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to calculate server bill quote.',
      );
    } finally {
      setQuoteLoading(false);
    }
  }, [discountCode, matchingItems, numericCafeId, paymentMode]);

  useEffect(() => {
    void refreshQuote();
  }, [refreshQuote]);

  const goToOrderTracker = useCallback(
    (orderId: number) => {
      router.replace({
        pathname: '/cafe/[cafeId]/order/[orderId]',
        params: {
          cafeId: String(numericCafeId),
          orderId: String(orderId),
        },
      });
    },
    [numericCafeId, router],
  );

  const handleApplyPromo = () => {
    setDiscountCode(promoInput);
  };

  const handleClearPromo = () => {
    setPromoInput('');
    setDiscountCode('');
  };

  const handlePlaceOrder = async () => {
    const errors: { name?: string; phone?: string } = {};
    if (!customerName.trim()) {
      errors.name = 'Please enter your name for pickup callout.';
    }
    if (!customerPhone.trim()) {
      errors.phone = 'Please enter your phone number so you can look up this order.';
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

      const createdRes = await customerApi.createOrder(numericCafeId, {
        table_no: tableNo.trim() || null,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        discount_code: discountCode || null,
        payment_mode: paymentMode,
        payment_method: paymentMode === 'online' ? 'razorpay' : 'counter',
        items: matchingItems.map((entry) => ({
          item_id: entry.itemId,
          variant_id: entry.variantId,
          addon_ids: entry.addons.map((a) => a.addon_id),
          quantity: entry.quantity,
          notes: entry.notes,
        })),
      });

      const createdOrder = createdRes.order;
      recordRecentOrder({
        kind: scope?.routePrefix === 's' ? 'stall' : 'cafe',
        outletId: numericCafeId,
        orderId: createdOrder.order_id,
        outletName: scope?.name || `Cafe #${numericCafeId}`,
        tokenLabel: createdOrder.token_label,
        pickupCode: createdOrder.pickup_code ?? null,
        total: createdOrder.total,
        currency,
        status: createdOrder.status,
        createdAt: createdOrder.created_at || new Date().toISOString(),
      });
      clearCart();

      if (paymentMode === 'counter') {
        goToOrderTracker(createdOrder.order_id);
        return;
      }

      if (!gatewayStatus?.configured) {
        Alert.alert(
          'Online Gateway Not Configured',
          'Order was placed cleanly! Pay at counter or wait for staff confirmation.',
          [{ text: 'View Order', onPress: () => goToOrderTracker(createdOrder.order_id) }],
        );
        return;
      }

      const payRes = await customerApi.createRazorpayOrder(
        numericCafeId,
        createdOrder.order_id,
      );
      if (payRes.payment.gateway_order?.mock_mode) {
        Alert.alert(
          'Gateway Running in Mock Mode',
          'Order created! Because Razorpay on the server is in mock mode, complete payment on the tracker or at the counter.',
          [{ text: 'Open Tracker', onPress: () => goToOrderTracker(createdOrder.order_id) }],
        );
        return;
      }

      setPendingOrder(createdOrder);
      setRazorpayData(payRes.payment);
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to place your order right now.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyPayment = async (resp: RazorpaySuccessResponse) => {
    if (!pendingOrder) return;
    try {
      const verifyRes = await customerApi.verifyRazorpayPayment(numericCafeId, {
        order_id: pendingOrder.order_id,
        razorpay_order_id: resp.razorpay_order_id,
        razorpay_payment_id: resp.razorpay_payment_id,
        razorpay_signature: resp.razorpay_signature,
      });
      const paid = verifyRes.order;
      recordRecentOrder({
        kind: scope?.routePrefix === 's' ? 'stall' : 'cafe',
        outletId: numericCafeId,
        orderId: paid.order_id,
        outletName: scope?.name || `Cafe #${numericCafeId}`,
        tokenLabel: paid.token_label,
        pickupCode: paid.pickup_code ?? null,
        total: paid.total,
        currency,
        status: paid.status,
        createdAt: paid.created_at || new Date().toISOString(),
      });
      setRazorpayData(null);
      goToOrderTracker(paid.order_id);
    } catch (err) {
      setRazorpayData(null);
      Alert.alert(
        'Payment Verification Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Could not verify payment signature.',
        [{ text: 'Open Order', onPress: () => goToOrderTracker(pendingOrder.order_id) }],
      );
    }
  };

  const handlePaymentFailure = async (reason: string) => {
    if (!pendingOrder) return;
    try {
      await customerApi.recordRazorpayFailure(numericCafeId, {
        order_id: pendingOrder.order_id,
        razorpay_order_id: razorpayData?.razorpay_order_id,
        reason,
      });
    } catch {
      // Non-fatal
    }
    setRazorpayData(null);
    Alert.alert('Payment Failed', reason, [
      { text: 'Track Order', onPress: () => goToOrderTracker(pendingOrder.order_id) },
    ]);
  };

  if (matchingItems.length === 0 && !razorpayData) {
    return (
      <ScreenContainer scroll edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title="Checkout" showBack />
        <EmptyState
          icon="cart-outline"
          title="Your cart is empty"
          description="Add delicious dishes from the menu before checking out."
          actionLabel="Back to Menu"
          onAction={() => router.back()}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll edges={['top', 'left', 'right', 'bottom']}>
      <HeaderBar
        title="Checkout"
        subtitle={scope?.name || `Cafe #${numericCafeId}`}
        showBack
      />

      <ColdStartBanner visible={serverWaking} />

      <CartLineItemsSection
        title="Your Items"
        items={matchingItems}
        currency={currency}
        onUpdateQty={updateQuantity}
      />

      <Card>
        <View style={styles.promoHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Promo Code
          </Text>
          {quote?.discount_code ? (
            <Badge label={`Applied: ${quote.discount_code}`} tone="success" />
          ) : null}
        </View>
        <TextField
          value={promoInput}
          onChangeText={setPromoInput}
          placeholder="Enter discount code"
          autoCapitalize="characters"
        />
        <View style={styles.promoActions}>
          <View style={styles.flex}>
            <Button
              title="Apply Code"
              size="sm"
              variant="outline"
              onPress={handleApplyPromo}
              disabled={!promoInput.trim()}
              fullWidth
            />
          </View>
          {discountCode ? (
            <Button
              title="Remove"
              size="sm"
              variant="ghost"
              onPress={handleClearPromo}
            />
          ) : null}
        </View>
      </Card>

      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Guest & Pickup Details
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
          label="Table / Seat Number (Optional)"
          value={tableNo}
          onChangeText={setTableNo}
          placeholder="Leave blank for counter pickup"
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
            ? `Place Order • ${formatCurrency(quote.total, currency)}`
            : 'Place Order'
        }
        size="lg"
        loading={submitting}
        disabled={quoteLoading || Boolean(quoteError) || !quote}
        onPress={() => void handlePlaceOrder()}
        fullWidth
      />

      <RazorpayCheckoutModal
        visible={Boolean(razorpayData && pendingOrder)}
        payment={razorpayData}
        merchantName={scope?.name || 'BiteByte Cafe'}
        description={
          pendingOrder ? `Order #${pendingOrder.order_id}` : 'Cafe Order'
        }
        prefill={{
          name: customerName.trim(),
          contact: customerPhone.trim(),
        }}
        onVerify={handleVerifyPayment}
        onFailure={handlePaymentFailure}
        onDismiss={() => {
          const targetId = pendingOrder?.order_id;
          setRazorpayData(null);
          if (targetId) {
            goToOrderTracker(targetId);
          }
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  promoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  promoActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  flex: {
    flex: 1,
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
