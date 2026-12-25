import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { ApiClientError, foodCourtApi } from '@/api';
import {
  Badge,
  Card,
  ColdStartBanner,
  EmptyState,
  ErrorState,
  HeaderBar,
  LoadingState,
  ScreenContainer,
} from '@/components';
import { DISPLAY_POLL_INTERVAL_MS } from '@/constants/config';
import { formatTime } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { usePolling } from '@/hooks/usePolling';
import { useServerWaking } from '@/hooks/useServerWaking';
import { useTheme } from '@/hooks/useTheme';
import type { FoodCourtDisplayResponse } from '@/types/api';

export default function FoodCourtReadyDisplayScreen() {
  const theme = useTheme();
  const serverWaking = useServerWaking();
  const { foodCourtId } = useLocalSearchParams<{ foodCourtId: string }>();
  const numericFcId = Number(foodCourtId);

  const [display, setDisplay] = useState<FoodCourtDisplayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDisplay = useCallback(async () => {
    if (!Number.isInteger(numericFcId) || numericFcId <= 0) {
      setError('Invalid food court ID.');
      setLoading(false);
      return;
    }

    try {
      const res = await foodCourtApi.getReadyDisplay(numericFcId);
      setDisplay(res);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load Ready TV feed.',
      );
    } finally {
      setLoading(false);
    }
  }, [numericFcId]);

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(
    loadDisplay,
    DISPLAY_POLL_INTERVAL_MS,
    { enabled: true, immediate: true },
  );

  if (loading && !display) {
    return (
      <ScreenContainer edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title="Now Ready Board" showBack />
        <LoadingState
          message="Connecting to Food Court Ready Board…"
          serverWaking={serverWaking}
        />
      </ScreenContainer>
    );
  }

  if (error && !display) {
    return (
      <ScreenContainer scroll edges={['top', 'left', 'right', 'bottom']}>
        <HeaderBar title="Now Ready Board" showBack />
        <ErrorState
          title="Ready Board Unavailable"
          message={error}
          onRetry={() => void refreshNow()}
        />
      </ScreenContainer>
    );
  }

  const stalls = display?.stalls ?? [];

  return (
    <ScreenContainer
      scroll
      edges={['top', 'left', 'right', 'bottom']}
      refreshing={isRefreshing}
      onRefresh={() => void refreshNow()}>
      <HeaderBar
        title="Now Ready for Pickup"
        subtitle={
          display?.food_court.name
            ? `${display.food_court.name}${lastUpdated ? ` • Synced ${formatTime(lastUpdated.toISOString())}` : ''}`
            : undefined
        }
        showBack
      />

      <ColdStartBanner visible={serverWaking} />

      {stalls.length === 0 ? (
        <EmptyState
          icon="tv-outline"
          title="No active stalls"
          description="Stall pickup tokens will appear here automatically once food is ready."
        />
      ) : (
        stalls.map((stall) => (
          <Card key={stall.cafe_id}>
            <View style={styles.stallHeader}>
              <Text style={[styles.stallTitle, { color: theme.text }]}>
                {stall.name}
              </Text>
              <Badge
                label={stall.is_open ? `Prefix ${stall.token_prefix}` : 'Closed'}
                tone={stall.is_open ? 'accent' : 'neutral'}
              />
            </View>

            {stall.ready_tokens.length === 0 ? (
              <Text style={[styles.noneText, { color: theme.textMuted }]}>
                No orders currently waiting at this counter.
              </Text>
            ) : (
              <View style={styles.tokensWrap}>
                {stall.ready_tokens.map((tok) => (
                  <View
                    key={tok.order_id}
                    style={[
                      styles.tokenPill,
                      {
                        backgroundColor: theme.successSoft,
                        borderColor: theme.success,
                      },
                    ]}>
                    <Text style={[styles.tokenLabel, { color: theme.success }]}>
                      {tok.token_label}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </Card>
        ))
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  stallHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  stallTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
  },
  noneText: {
    fontSize: 13,
    fontWeight: '500',
  },
  tokensWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  tokenPill: {
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md + 4,
    paddingVertical: Spacing.sm + 2,
  },
  tokenLabel: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
});
