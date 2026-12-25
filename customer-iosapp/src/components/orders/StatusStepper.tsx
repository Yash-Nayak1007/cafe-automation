import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ORDER_STATUS_FLOW, ORDER_STATUS_META } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { OrderStatus } from '@/types/api';

interface StatusStepperProps {
  status: OrderStatus;
}

export function StatusStepper({ status }: StatusStepperProps) {
  const theme = useTheme();

  if (status === 'cancelled') {
    return (
      <View
        style={[
          styles.cancelledBox,
          { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
        ]}>
        <Ionicons name="close-circle" size={20} color={theme.danger} />
        <Text style={[styles.cancelledText, { color: theme.danger }]}>
          Order Cancelled
        </Text>
      </View>
    );
  }

  const currentIdx = Math.max(0, ORDER_STATUS_FLOW.indexOf(status));

  return (
    <View style={styles.container}>
      {ORDER_STATUS_FLOW.map((stepStatus, idx) => {
        const completed = idx <= currentIdx;
        const isCurrent = idx === currentIdx;
        const meta = ORDER_STATUS_META[stepStatus];

        return (
          <View key={stepStatus} style={styles.stepRow}>
            <View style={styles.indicatorCol}>
              <View
                style={[
                  styles.circle,
                  {
                    backgroundColor: completed
                      ? theme.primary
                      : theme.surfaceElevated,
                    borderColor: completed ? theme.primary : theme.borderStrong,
                  },
                ]}>
                {completed ? (
                  <Ionicons
                    name={isCurrent ? 'ellipse' : 'checkmark'}
                    size={isCurrent ? 10 : 13}
                    color="#FFFFFF"
                  />
                ) : null}
              </View>
              {idx < ORDER_STATUS_FLOW.length - 1 ? (
                <View
                  style={[
                    styles.line,
                    {
                      backgroundColor:
                        idx < currentIdx ? theme.primary : theme.border,
                    },
                  ]}
                />
              ) : null}
            </View>

            <View style={styles.textCol}>
              <Text
                style={[
                  styles.stepTitle,
                  {
                    color: completed ? theme.text : theme.textMuted,
                    fontWeight: isCurrent ? '800' : '600',
                  },
                ]}>
                {meta.label}
              </Text>
              {isCurrent ? (
                <Text style={[styles.stepDesc, { color: theme.textSecondary }]}>
                  {meta.description}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 2,
  },
  stepRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  indicatorCol: {
    alignItems: 'center',
    width: 24,
  },
  circle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: {
    width: 2,
    height: 20,
    marginVertical: 2,
  },
  textCol: {
    flex: 1,
    paddingBottom: 8,
    gap: 2,
  },
  stepTitle: {
    fontSize: 14,
  },
  stepDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  cancelledBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  cancelledText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
