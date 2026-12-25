import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

import { useAuth } from '@/hooks/useAuth';
import { useNotifications } from '@/hooks/useNotifications';
import type { Order } from '@/types/api';

interface UseNewOrderAlertsOptions {
  targetRoute?: string;
  shouldNotifyOrder?: (order: Order) => boolean;
  highlightDurationMs?: number;
  haptics?: boolean;
}

/**
 * Tracks seen order IDs across foreground polls, highlights fresh arrivals,
 * triggers haptic feedback, and dispatches local iOS notifications for new orders.
 */
export function useNewOrderAlerts({
  targetRoute,
  shouldNotifyOrder,
  highlightDurationMs = 12_000,
  haptics = true,
}: UseNewOrderAlertsOptions = {}) {
  const { user, cafe } = useAuth();
  const { notifyNewOrders } = useNotifications();

  const [newOrderIds, setNewOrderIds] = useState<number[]>([]);

  const seenOrderIdsRef = useRef<Set<number> | null>(null);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const shouldNotifyRef = useRef(shouldNotifyOrder);

  useEffect(() => {
    shouldNotifyRef.current = shouldNotifyOrder;
  }, [shouldNotifyOrder]);

  // Clear tracked order IDs if the active staff member or cafe changes.
  useEffect(() => {
    seenOrderIdsRef.current = null;
    setNewOrderIds([]);
  }, [user?.user_id, cafe?.cafe_id]);

  // Clean up pending highlight timers on unmount.
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const resetSeenOrders = useCallback(() => {
    seenOrderIdsRef.current = null;
    setNewOrderIds([]);
  }, []);

  const processOrders = useCallback(
    (incoming: Order[]) => {
      const incomingIds = incoming.map((o) => o.order_id);

      // Seed existing orders on the initial load without triggering alert banners.
      if (seenOrderIdsRef.current === null) {
        seenOrderIdsRef.current = new Set(incomingIds);
        return;
      }

      const freshOrders = incoming.filter(
        (order) => !seenOrderIdsRef.current?.has(order.order_id),
      );
      incomingIds.forEach((id) => seenOrderIdsRef.current?.add(id));

      if (freshOrders.length === 0) return;

      const alertOrders = shouldNotifyRef.current
        ? freshOrders.filter(shouldNotifyRef.current)
        : freshOrders;

      if (alertOrders.length === 0) return;

      const alertIds = alertOrders.map((o) => o.order_id);
      setNewOrderIds((prev) => Array.from(new Set([...prev, ...alertIds])));

      if (haptics && Platform.OS !== 'web') {
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => {});
      }

      void notifyNewOrders(alertOrders, {
        cafeName: cafe?.name,
        currency: cafe?.currency,
        targetRoute,
      });

      const timer = setTimeout(() => {
        timersRef.current.delete(timer);
        setNewOrderIds((prev) => prev.filter((id) => !alertIds.includes(id)));
      }, highlightDurationMs);
      timersRef.current.add(timer);
    },
    [
      cafe?.currency,
      cafe?.name,
      haptics,
      highlightDurationMs,
      notifyNewOrders,
      targetRoute,
    ],
  );

  return {
    newOrderIds,
    processOrders,
    resetSeenOrders,
  };
}
