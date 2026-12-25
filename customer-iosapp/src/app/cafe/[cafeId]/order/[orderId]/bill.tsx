import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';

import { ApiClientError, customerApi } from '@/api';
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
import type { Order, PublicCafe } from '@/types/api';
import {
  buildCafeBillHtml,
  printHtmlBill,
  sharePdfBill,
} from '@/utils/billPrinter';

export default function CafeOrderBillScreen() {
  const theme = useTheme();
  const serverWaking = useServerWaking();
  const { cafeId, orderId } = useLocalSearchParams<{
    cafeId: string;
    orderId: string;
  }>();
  const numericCafeId = Number(cafeId);
  const numericOrderId = Number(orderId);

  const [cafe, setCafe] = useState<PublicCafe | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [sharing, setSharing] = useState(false);

  const loadBill = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [orderRes, cafeRes] = await Promise.all([
        customerApi.getOrder(numericCafeId, numericOrderId),
        customerApi.getCafe(numericCafeId).catch(() => null),
      ]);
      setOrder(orderRes.order);
      if (cafeRes?.cafe) setCafe(cafeRes.cafe);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load receipt.',
      );
    } finally {
      setLoading(false);
    }
  }, [numericCafeId, numericOrderId]);

  useEffect(() => {
    void loadBill();
  }, [loadBill]);

  const currency = cafe?.currency || 'INR';

  const billHtml = useMemo(() => {
    if (!order) return '';
    return buildCafeBillHtml({
      order,
      cafeName: cafe?.name || `Cafe #${numericCafeId}`,
      address: cafe?.address,
      phone: cafe?.phone,
      currency,
    });
  }, [cafe?.address, cafe?.name, cafe?.phone, currency, numericCafeId, order]);

  const handlePrint = async () => {
    if (!billHtml) return;
    setPrinting(true);
    try {
      await printHtmlBill(billHtml);
    } catch (err) {
      Alert.alert(
        'Print Cancelled',
        err instanceof Error ? err.message : 'Unable to open iOS print sheet.',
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
        err instanceof Error ? err.message : 'Unable to generate PDF receipt.',
      );
    } finally {
      setSharing(false);
    }
  };

  if (loading && !order) {
    return (
      <ScreenContainer edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title="Order Receipt" showBack />
        <LoadingState message="Loading receipt…" serverWaking={serverWaking} />
      </ScreenContainer>
    );
  }

  if (error || !order) {
    return (
      <ScreenContainer scroll edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title="Order Receipt" showBack />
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
        title="Itemized Receipt"
        subtitle={cafe?.name || `Order #${order.order_id}`}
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
        heading={cafe?.name || `Cafe #${numericCafeId}`}
        subtitle={cafe?.address}
        orderNumber={`Order #${order.order_id}${order.token_label ? ` • Token ${order.token_label}` : ''}`}
        createdAt={order.created_at}
        tableNo={order.table_no}
        customerName={order.customer_name}
        customerPhone={order.customer_phone}
        paymentStatus={order.payment_status}
        paymentMethod={order.payment_method}
        razorpayPaymentId={order.razorpay_payment_id}
        currency={currency}
        subtotal={order.subtotal}
        discountAmount={order.discount_amount}
        discountCode={order.discount_code}
        onlineDiscountAmount={order.online_discount_amount}
        tax={order.tax}
        total={order.total}>
        <OrderItemsReceiptSection
          items={order.items ?? []}
          currency={currency}
        />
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
