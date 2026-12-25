import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';

import { ApiClientError, foodCourtApi } from '@/api';
import {
  Button,
  ColdStartBanner,
  ErrorState,
  HeaderBar,
  LoadingState,
  OrderBillCard,
  OrderItemsReceiptSection,
  ScreenContainer,
} from '@/components';
import { Spacing } from '@/constants/theme';
import { useServerWaking } from '@/hooks/useServerWaking';
import { useTheme } from '@/hooks/useTheme';
import type { FoodCourtOrder } from '@/types/api';
import {
  buildFoodCourtBillHtml,
  printHtmlBill,
  sharePdfBill,
} from '@/utils/billPrinter';

export default function FoodCourtOrderBillScreen() {
  const theme = useTheme();
  const serverWaking = useServerWaking();
  const { foodCourtId, fcOrderId } = useLocalSearchParams<{
    foodCourtId: string;
    fcOrderId: string;
  }>();

  const numericFcId = Number(foodCourtId);
  const numericFcOrderId = Number(fcOrderId);

  const [fcOrder, setFcOrder] = useState<FoodCourtOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [sharing, setSharing] = useState(false);

  const loadBill = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await foodCourtApi.getOrder(numericFcId, numericFcOrderId);
      setFcOrder(res.food_court_order);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load food court receipt.',
      );
    } finally {
      setLoading(false);
    }
  }, [numericFcId, numericFcOrderId]);

  useEffect(() => {
    void loadBill();
  }, [loadBill]);

  const currency = fcOrder?.sub_orders?.[0]?.currency || 'INR';

  const billHtml = useMemo(() => {
    if (!fcOrder) return '';
    return buildFoodCourtBillHtml({ fcOrder, currency });
  }, [currency, fcOrder]);

  const handlePrint = async () => {
    if (!billHtml) return;
    setPrinting(true);
    try {
      await printHtmlBill(billHtml);
    } catch (err) {
      Alert.alert(
        'Print Cancelled',
        err instanceof Error ? err.message : 'Unable to print bill.',
      );
    } finally {
      setPrinting(false);
    }
  };

  const handleSharePdf = async () => {
    if (!billHtml) return;
    setSharing(true);
    try {
      await sharePdfBill(billHtml);
    } catch (err) {
      Alert.alert(
        'Share Failed',
        err instanceof Error ? err.message : 'Unable to share PDF bill.',
      );
    } finally {
      setSharing(false);
    }
  };

  if (loading && !fcOrder) {
    return (
      <ScreenContainer edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title="Combined Bill" showBack />
        <LoadingState
          message="Loading combined receipt…"
          serverWaking={serverWaking}
        />
      </ScreenContainer>
    );
  }

  if (error || !fcOrder) {
    return (
      <ScreenContainer scroll edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title="Combined Bill" showBack />
        <ErrorState
          title="Receipt Unavailable"
          message={error || 'Order not found.'}
          onRetry={() => void loadBill()}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll edges={['top', 'left', 'right', 'bottom']}>
      <HeaderBar
        title="Combined Receipt"
        subtitle={fcOrder.food_court_name || `Order #FC-${fcOrder.fc_order_id}`}
        showBack
      />

      <ColdStartBanner visible={serverWaking} />

      <View style={styles.actionsRow}>
        <View style={styles.flex}>
          <Button
            title="Print"
            variant="outline"
            loading={printing}
            onPress={() => void handlePrint()}
            leftIcon={
              <Ionicons name="print-outline" size={17} color={theme.primary} />
            }
            fullWidth
          />
        </View>
        <View style={styles.flex}>
          <Button
            title="Share PDF"
            loading={sharing}
            onPress={() => void handleSharePdf()}
            leftIcon={<Ionicons name="share-outline" size={17} color="#FFFFFF" />}
            fullWidth
          />
        </View>
      </View>

      <OrderBillCard
        heading={fcOrder.food_court_name || `Food Court #${numericFcId}`}
        orderNumber={`Combined Order #FC-${fcOrder.fc_order_id}`}
        createdAt={fcOrder.created_at}
        tableNo={fcOrder.table_no}
        customerName={fcOrder.customer_name}
        customerPhone={fcOrder.customer_phone}
        paymentStatus={fcOrder.payment_status}
        paymentMethod={fcOrder.payment_method}
        razorpayPaymentId={fcOrder.razorpay_payment_id}
        currency={currency}
        subtotal={fcOrder.subtotal}
        discountAmount={fcOrder.discount_amount}
        tax={fcOrder.tax}
        total={fcOrder.total}>
        {(fcOrder.sub_orders ?? []).map((sub) => (
          <OrderItemsReceiptSection
            key={sub.order_id}
            title={sub.cafe_name}
            tokenLabel={sub.token_label}
            status={sub.status}
            items={sub.items ?? []}
            currency={sub.currency || currency}
          />
        ))}
      </OrderBillCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  flex: {
    flex: 1,
  },
});
