import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus, Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';

import { formatCurrency, ORDER_STATUS_META } from '@/constants/orders';
import { type AppPortal } from '@/constants/roles';
import { useAuth } from '@/hooks/useAuth';
import type { Order } from '@/types/api';

const ALERTS_ENABLED_KEY = 'bitebyte_alerts_enabled';
const ALERTS_SOUND_KEY = 'bitebyte_alerts_sound';

export type NotificationPermissionState =
  | 'undetermined'
  | 'granted'
  | 'denied'
  | 'unsupported';

export interface NotifyOrdersOptions {
  cafeName?: string | null;
  currency?: string;
  targetRoute?: string;
}

export interface TestNotificationResult {
  ok: boolean;
  message: string;
}

export interface NotificationContextValue {
  permissionStatus: NotificationPermissionState;
  alertsEnabled: boolean;
  soundEnabled: boolean;
  setAlertsEnabled: (next: boolean) => Promise<void>;
  setSoundEnabled: (next: boolean) => Promise<void>;
  requestPermissions: () => Promise<NotificationPermissionState>;
  refreshPermissionStatus: () => Promise<NotificationPermissionState>;
  openSystemSettings: () => Promise<void>;
  notifyNewOrders: (orders: Order[], options?: NotifyOrdersOptions) => Promise<void>;
  sendTestNotification: () => Promise<TestNotificationResult>;
}

export const NotificationContext = createContext<
  NotificationContextValue | undefined
>(undefined);

const handlerPrefs = {
  alertsEnabled: true,
  soundEnabled: true,
};

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: handlerPrefs.alertsEnabled,
      shouldShowList: handlerPrefs.alertsEnabled,
      shouldPlaySound: handlerPrefs.alertsEnabled && handlerPrefs.soundEnabled,
      shouldSetBadge: false,
    }),
  });
}

async function readBoolPref(key: string, fallback: boolean): Promise<boolean> {
  try {
    const raw =
      Platform.OS === 'web'
        ? typeof window !== 'undefined'
          ? window.localStorage.getItem(key)
          : null
        : await SecureStore.getItemAsync(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return fallback;
  } catch {
    return fallback;
  }
}

async function writeBoolPref(key: string, value: boolean): Promise<void> {
  try {
    const serialized = value ? 'true' : 'false';
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(key, serialized);
      }
      return;
    }
    await SecureStore.setItemAsync(key, serialized, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  } catch {
    // Ignore preference persistence errors
  }
}

function mapPermissionResponse(
  res: Notifications.NotificationPermissionsStatus,
): NotificationPermissionState {
  if (
    res.granted ||
    res.status === 'granted' ||
    res.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED ||
    res.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL ||
    res.ios?.status === Notifications.IosAuthorizationStatus.EPHEMERAL
  ) {
    return 'granted';
  }
  if (
    res.status === 'denied' ||
    res.ios?.status === Notifications.IosAuthorizationStatus.DENIED
  ) {
    return 'denied';
  }
  return 'undetermined';
}

function describeOrderRef(order: Order): string {
  if (order.token_label) return `Token ${order.token_label}`;
  if (order.token_no !== null && order.token_no !== undefined) {
    return `Token #${order.token_no}`;
  }
  if (order.table_no) return `Table ${order.table_no}`;
  return `Order #${order.order_id}`;
}

type SafeNotificationRoute =
  | '/(kitchen)'
  | '/(stall)'
  | '/(manager)/orders'
  | '/(manager)/kitchen'
  | '/(owner)/monitor';

function resolveSafePortalRoute(
  portal: AppPortal | null,
  requestedRoute: unknown,
): SafeNotificationRoute | null {
  if (!portal) return null;
  if (typeof requestedRoute === 'string') {
    if (portal === 'kitchen' && requestedRoute === '/(kitchen)') {
      return '/(kitchen)';
    }
    if (portal === 'stall' && requestedRoute === '/(stall)') {
      return '/(stall)';
    }
    if (
      portal === 'manager' &&
      (requestedRoute === '/(manager)/orders' ||
        requestedRoute === '/(manager)/kitchen')
    ) {
      return requestedRoute;
    }
    if (portal === 'owner' && requestedRoute === '/(owner)/monitor') {
      return '/(owner)/monitor';
    }
  }
  if (portal === 'kitchen') return '/(kitchen)';
  if (portal === 'stall') return '/(stall)';
  if (portal === 'manager') return '/(manager)/orders';
  return '/(owner)/monitor';
}

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { status, portal, user, cafe } = useAuth();

  const [permissionStatus, setPermissionStatus] =
    useState<NotificationPermissionState>(
      Platform.OS === 'web' ? 'unsupported' : 'undetermined',
    );
  const [alertsEnabled, setAlertsEnabledState] = useState(true);
  const [soundEnabled, setSoundEnabledState] = useState(true);
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  const permissionRef = useRef<NotificationPermissionState>(permissionStatus);
  const alertsEnabledRef = useRef(alertsEnabled);
  const soundEnabledRef = useRef(soundEnabled);
  const hasAutoPromptedRef = useRef(false);
  const notifiedOrderIdsRef = useRef<Set<number>>(new Set());
  const handledResponseIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    permissionRef.current = permissionStatus;
  }, [permissionStatus]);

  useEffect(() => {
    alertsEnabledRef.current = alertsEnabled;
    handlerPrefs.alertsEnabled = alertsEnabled;
  }, [alertsEnabled]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    handlerPrefs.soundEnabled = soundEnabled;
  }, [soundEnabled]);

  // Reset deduplicated order notifications whenever the active session or outlet changes.
  useEffect(() => {
    notifiedOrderIdsRef.current.clear();
  }, [status, user?.user_id, cafe?.cafe_id]);

  const refreshPermissionStatus =
    useCallback(async (): Promise<NotificationPermissionState> => {
      if (Platform.OS === 'web') {
        setPermissionStatus('unsupported');
        return 'unsupported';
      }
      try {
        const res = await Notifications.getPermissionsAsync();
        const mapped = mapPermissionResponse(res);
        setPermissionStatus(mapped);
        return mapped;
      } catch {
        return permissionRef.current;
      }
    }, []);

  const requestPermissions =
    useCallback(async (): Promise<NotificationPermissionState> => {
      if (Platform.OS === 'web') {
        setPermissionStatus('unsupported');
        return 'unsupported';
      }
      try {
        const existing = await Notifications.getPermissionsAsync();
        const mappedExisting = mapPermissionResponse(existing);
        if (mappedExisting === 'granted') {
          setPermissionStatus('granted');
          return 'granted';
        }
        const requested = await Notifications.requestPermissionsAsync({
          ios: {
            allowAlert: true,
            allowBadge: true,
            allowSound: true,
          },
        });
        const mappedRequested = mapPermissionResponse(requested);
        setPermissionStatus(mappedRequested);
        return mappedRequested;
      } catch {
        return permissionRef.current;
      }
    }, []);

  // Load saved alert preferences and initial OS permission status.
  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      const [savedAlerts, savedSound] = await Promise.all([
        readBoolPref(ALERTS_ENABLED_KEY, true),
        readBoolPref(ALERTS_SOUND_KEY, true),
      ]);
      if (!active) return;
      setAlertsEnabledState(savedAlerts);
      setSoundEnabledState(savedSound);
      handlerPrefs.alertsEnabled = savedAlerts;
      handlerPrefs.soundEnabled = savedSound;
      await refreshPermissionStatus();
      if (active) {
        setPrefsLoaded(true);
      }
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, [refreshPermissionStatus]);

  // Refresh permission state when returning from iOS Settings.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        void refreshPermissionStatus();
      }
    });
    return () => sub.remove();
  }, [refreshPermissionStatus]);

  // Prompt once after staff sign in if notification permission has not been decided yet.
  useEffect(() => {
    if (
      Platform.OS === 'web' ||
      !prefsLoaded ||
      status !== 'authenticated' ||
      !alertsEnabled ||
      permissionStatus !== 'undetermined' ||
      hasAutoPromptedRef.current
    ) {
      return;
    }
    hasAutoPromptedRef.current = true;
    void requestPermissions();
  }, [alertsEnabled, permissionStatus, prefsLoaded, requestPermissions, status]);

  const handleNotificationResponse = useCallback(
    (response: Notifications.NotificationResponse | null) => {
      if (!response || status !== 'authenticated' || !portal) return;
      const reqId = response.notification.request.identifier;
      if (handledResponseIdsRef.current.has(reqId)) return;
      handledResponseIdsRef.current.add(reqId);

      const targetRoute = resolveSafePortalRoute(
        portal,
        response.notification.request.content.data?.targetRoute,
      );
      if (targetRoute) {
        router.replace(targetRoute);
      }
      if (Platform.OS !== 'web') {
        Notifications.clearLastNotificationResponse();
      }
    },
    [portal, router, status],
  );

  // Route taps on notifications to the appropriate live orders screen.
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) {
      handleNotificationResponse(lastResponse);
    }

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      handleNotificationResponse(response);
    });
    return () => sub.remove();
  }, [handleNotificationResponse]);

  const setAlertsEnabled = useCallback(
    async (next: boolean) => {
      setAlertsEnabledState(next);
      handlerPrefs.alertsEnabled = next;
      await writeBoolPref(ALERTS_ENABLED_KEY, next);
      if (next && permissionRef.current === 'undetermined') {
        await requestPermissions();
      }
    },
    [requestPermissions],
  );

  const setSoundEnabled = useCallback(async (next: boolean) => {
    setSoundEnabledState(next);
    handlerPrefs.soundEnabled = next;
    await writeBoolPref(ALERTS_SOUND_KEY, next);
  }, []);

  const openSystemSettings = useCallback(async () => {
    try {
      await Linking.openSettings();
    } catch {
      // Ignore settings open failure on unsupported environments
    }
  }, []);

  const notifyNewOrders = useCallback(
    async (orders: Order[], options?: NotifyOrdersOptions) => {
      if (
        Platform.OS === 'web' ||
        !alertsEnabledRef.current ||
        permissionRef.current !== 'granted' ||
        orders.length === 0
      ) {
        return;
      }

      const freshOrders = orders.filter(
        (order) => !notifiedOrderIdsRef.current.has(order.order_id),
      );
      if (freshOrders.length === 0) return;

      freshOrders.forEach((order) =>
        notifiedOrderIdsRef.current.add(order.order_id),
      );

      const currency = options?.currency ?? cafe?.currency ?? 'INR';
      const subtitle = options?.cafeName ?? cafe?.name ?? undefined;
      const targetRoute = options?.targetRoute;

      let title: string;
      let body: string;

      if (freshOrders.length === 1) {
        const order = freshOrders[0];
        const refLabel = describeOrderRef(order);
        const totalLabel = formatCurrency(order.total, currency);
        const customerPart = order.customer_name ? ` • ${order.customer_name}` : '';
        const statusLabel = ORDER_STATUS_META[order.status]?.label ?? order.status;
        title = `New Order • ${refLabel}`;
        body = `${totalLabel}${customerPart} (${statusLabel})`;
      } else {
        const previewRefs = freshOrders
          .slice(0, 3)
          .map(describeOrderRef)
          .join(', ');
        const remainder = freshOrders.length - 3;
        const suffix = remainder > 0 ? ` (+${remainder} more)` : '';
        title = `${freshOrders.length} New Orders Received`;
        body = `${previewRefs}${suffix} — tap to view live queue`;
      }

      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title,
            subtitle,
            body,
            sound: soundEnabledRef.current ? 'default' : false,
            interruptionLevel: 'active',
            data: {
              type: 'new_order',
              orderIds: freshOrders.map((o) => o.order_id),
              targetRoute,
            },
          },
          trigger: null,
        });
      } catch {
        // Ignore transient local notification scheduling failures
      }
    },
    [cafe?.currency, cafe?.name],
  );

  const sendTestNotification =
    useCallback(async (): Promise<TestNotificationResult> => {
      if (Platform.OS === 'web') {
        return {
          ok: false,
          message: 'iOS alert previews require testing on a real iPhone or iOS Simulator.',
        };
      }
      if (!alertsEnabledRef.current) {
        return {
          ok: false,
          message: 'Turn on Order Alerts above before sending a test alert.',
        };
      }

      let perm = permissionRef.current;
      if (perm === 'undetermined') {
        perm = await requestPermissions();
      }
      if (perm !== 'granted') {
        return {
          ok: false,
          message: 'Notifications are disabled in iOS Settings for this app.',
        };
      }

      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'BiteByte Test Alert',
            subtitle: cafe?.name || 'BiteByte Staff',
            body: 'Live order banners and alert chimes are ready on this iPhone.',
            sound: soundEnabledRef.current ? 'default' : false,
            interruptionLevel: 'active',
            data: {
              type: 'test',
              targetRoute: resolveSafePortalRoute(portal, undefined),
            },
          },
          trigger: null,
        });
        return {
          ok: true,
          message: 'Test alert sent — you should see the banner at the top of your screen.',
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Could not schedule local test notification.',
        };
      }
    }, [cafe?.name, portal, requestPermissions]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      permissionStatus,
      alertsEnabled,
      soundEnabled,
      setAlertsEnabled,
      setSoundEnabled,
      requestPermissions,
      refreshPermissionStatus,
      openSystemSettings,
      notifyNewOrders,
      sendTestNotification,
    }),
    [
      alertsEnabled,
      notifyNewOrders,
      openSystemSettings,
      permissionStatus,
      refreshPermissionStatus,
      requestPermissions,
      sendTestNotification,
      setAlertsEnabled,
      setSoundEnabled,
      soundEnabled,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}
