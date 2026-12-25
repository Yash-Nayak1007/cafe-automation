import React, { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { ApiClientError, stallApi } from '@/api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/TextField';
import { formatCurrency } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Order } from '@/types/api';

interface StallPickupPanelProps {
  readyOrders: Order[];
  currency: string;
  selectedToken: string;
  onTokenChange: (token: string) => void;
  onHandoverCompleted: () => Promise<void> | void;
}

export function StallPickupPanel({
  readyOrders,
  currency,
  selectedToken,
  onTokenChange,
  onHandoverCompleted,
}: StallPickupPanelProps) {
  const theme = useTheme();
  const [pickupCode, setPickupCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [handingOver, setHandingOver] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifiedOrder, setVerifiedOrder] = useState<Order | null>(null);

  useEffect(() => {
    setVerifiedOrder(null);
    setVerifyError(null);
  }, [selectedToken]);

  const handleVerify = async () => {
    const cleanToken = selectedToken.trim().toUpperCase();
    const cleanCode = pickupCode.trim();
    if (!cleanToken || cleanCode.length !== 4) {
      setVerifyError(
        'Enter both token label (e.g. A-001) and the 4-digit customer pickup code.',
      );
      return;
    }

    setVerifyError(null);
    setVerifying(true);
    try {
      const res = await stallApi.verifyPickup({
        token_label: cleanToken,
        pickup_code: cleanCode,
      });
      setVerifiedOrder(res.order);
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {},
        );
      }
    } catch (err) {
      setVerifiedOrder(null);
      if (err instanceof ApiClientError) {
        const details = err.details as Record<string, unknown> | undefined;
        const remaining =
          typeof details?.attempts_remaining === 'number'
            ? ` (${details.attempts_remaining} attempt(s) left)`
            : '';
        setVerifyError(`${err.message}${remaining}`);
      } else {
        setVerifyError('Pickup verification failed.');
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleCollectCounterPayment = async () => {
    if (!verifiedOrder) return;
    setCollecting(true);
    try {
      const res = await stallApi.updateOrderPayment(verifiedOrder.order_id, {
        payment_status: 'paid',
        payment_method: 'counter',
      });
      setVerifiedOrder(res.order);
    } catch (err) {
      Alert.alert(
        'Payment Error',
        err instanceof ApiClientError
          ? err.message
          : 'Could not mark counter payment collected',
      );
    } finally {
      setCollecting(false);
    }
  };

  const handleCompleteHandover = async () => {
    if (!verifiedOrder) return;
    setHandingOver(true);
    try {
      await stallApi.handoverOrder(verifiedOrder.order_id);
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {},
        );
      }
      const label = verifiedOrder.token_label || `#${verifiedOrder.order_id}`;
      setVerifiedOrder(null);
      setPickupCode('');
      onTokenChange('');
      setVerifyError(null);
      await onHandoverCompleted();
      Alert.alert('Handed Over', `Order ${label} marked served.`);
    } catch (err) {
      Alert.alert(
        'Handover Failed',
        err instanceof ApiClientError ? err.message : 'Unable to complete handover',
      );
    } finally {
      setHandingOver(false);
    }
  };

  const needsCounterPayment =
    Boolean(verifiedOrder) &&
    verifiedOrder?.payment_status !== 'paid' &&
    (verifiedOrder?.payment_mode === 'counter' ||
      verifiedOrder?.payment_method === 'counter');

  return (
    <View style={styles.container}>
      <Card>
        <View style={styles.headingRow}>
          <Ionicons name="key-outline" size={20} color={theme.primary} />
          <Text style={[styles.heading, { color: theme.text }]}>
            Verify Token & Pickup Code
          </Text>
        </View>
        <Text style={[styles.hint, { color: theme.textSecondary }]}>
          Ask the customer for the 4-digit pickup code shown on their tracking or bill page.
        </Text>

        {readyOrders.length > 0 ? (
          <View style={styles.readyChipsWrap}>
            <Text style={[styles.readyLabel, { color: theme.textMuted }]}>
              READY TOKENS ({readyOrders.length})
            </Text>
            <View style={styles.readyChips}>
              {readyOrders.map((ord) => {
                const label = ord.token_label || `#${ord.order_id}`;
                const active =
                  selectedToken.trim().toUpperCase() === label.toUpperCase();
                return (
                  <Pressable
                    key={ord.order_id}
                    onPress={() => onTokenChange(label)}
                    style={[
                      styles.tokenChip,
                      {
                        backgroundColor: active
                          ? theme.primary
                          : theme.surfaceElevated,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.tokenChipText,
                        { color: active ? theme.onPrimary : theme.text },
                      ]}>
                      {label} • {ord.customer_name || 'Guest'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {verifyError ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
            ]}>
            <Text style={[styles.errorText, { color: theme.danger }]}>
              {verifyError}
            </Text>
          </View>
        ) : null}

        <TextField
          label="Token Number / Label"
          value={selectedToken}
          onChangeText={(text) => onTokenChange(text.toUpperCase())}
          placeholder="e.g. A-001"
          autoCapitalize="characters"
          autoCorrect={false}
        />

        <TextField
          label="4-Digit Pickup Code"
          value={pickupCode}
          onChangeText={(text) =>
            setPickupCode(text.replace(/\D/g, '').slice(0, 4))
          }
          placeholder="e.g. 4829"
          keyboardType="number-pad"
          maxLength={4}
          returnKeyType="done"
          onSubmitEditing={() => void handleVerify()}
        />

        <Button
          title="Verify Token & Code"
          onPress={() => void handleVerify()}
          loading={verifying}
          size="lg"
          fullWidth
          leftIcon={<Ionicons name="search" size={18} color={theme.onPrimary} />}
        />
      </Card>

      {verifiedOrder ? (
        <Card>
          <View style={styles.verifiedTop}>
            <View style={[styles.verifiedToken, { backgroundColor: theme.text }]}>
              <Text style={[styles.verifiedTokenText, { color: theme.background }]}>
                {verifiedOrder.token_label || `#${verifiedOrder.order_id}`}
              </Text>
            </View>
            <Badge
              label={
                verifiedOrder.payment_status === 'paid'
                  ? 'PAID'
                  : `Collect ${formatCurrency(verifiedOrder.total, currency)}`
              }
              tone={verifiedOrder.payment_status === 'paid' ? 'success' : 'warning'}
              dot
            />
          </View>

          <Text style={[styles.customerLine, { color: theme.textSecondary }]}>
            Customer:{' '}
            <Text style={{ fontWeight: '800', color: theme.text }}>
              {verifiedOrder.customer_name || 'Guest'}
            </Text>{' '}
            • Order #{verifiedOrder.order_id}
          </Text>

          <View
            style={[
              styles.verifiedItems,
              { borderTopColor: theme.border, borderBottomColor: theme.border },
            ]}>
            {(verifiedOrder.items ?? []).map((item) => (
              <Text
                key={item.order_item_id}
                style={[styles.verifiedItemLine, { color: theme.text }]}>
                <Text style={{ fontWeight: '800' }}>{item.quantity}×</Text>{' '}
                {item.item_name_snapshot}
                {item.variant_snapshot ? ` (${item.variant_snapshot})` : ''}
              </Text>
            ))}
          </View>

          {needsCounterPayment ? (
            <View style={styles.payGate}>
              <View
                style={[
                  styles.warningBox,
                  { backgroundColor: theme.warningSoft, borderColor: theme.warning },
                ]}>
                <Text style={[styles.warningText, { color: theme.warning }]}>
                  Pay at Counter order. Collect{' '}
                  {formatCurrency(verifiedOrder.total, currency)} first before handing over.
                </Text>
              </View>
              <Button
                title={`Collect Payment (${formatCurrency(verifiedOrder.total, currency)})`}
                onPress={() => void handleCollectCounterPayment()}
                loading={collecting}
                size="lg"
                fullWidth
                leftIcon={
                  <Ionicons name="wallet-outline" size={18} color={theme.onPrimary} />
                }
              />
            </View>
          ) : (
            <Button
              title="Confirm & Hand Over Order"
              onPress={() => void handleCompleteHandover()}
              loading={handingOver}
              size="lg"
              fullWidth
              leftIcon={
                <Ionicons
                  name="checkmark-done-circle-outline"
                  size={20}
                  color={theme.onPrimary}
                />
              }
            />
          )}
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.md,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  heading: {
    fontSize: 17,
    fontWeight: '800',
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
  },
  readyChipsWrap: {
    gap: Spacing.xs + 2,
  },
  readyLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  readyChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  tokenChip: {
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  tokenChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  errorBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  verifiedTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  verifiedToken: {
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
  },
  verifiedTokenText: {
    fontSize: 20,
    fontWeight: '900',
  },
  customerLine: {
    fontSize: 13,
  },
  verifiedItems: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingVertical: Spacing.md,
    gap: 6,
  },
  verifiedItemLine: {
    fontSize: 14,
    fontWeight: '600',
  },
  payGate: {
    gap: Spacing.md,
  },
  warningBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
  },
  warningText: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
});
