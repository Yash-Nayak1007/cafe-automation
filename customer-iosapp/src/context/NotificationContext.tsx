import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';

const ALERTS_ENABLED_KEY = 'bitebyte_cust_alerts_enabled';
const ALERTS_SOUND_KEY = 'bitebyte_cust_alerts_sound';

export type NotificationPermissionState =
  | 'undetermined'
  | 'granted'
  | 'denied'
  | 'unsupported';

export interface ReadyAlertPayload {
  uniqueKey: string;
  title: string;
  subtitle?: string;
  body: string;
  route?: string;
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
  notifyOrderReady: (payload: ReadyAlertPayload) => Promise<void>;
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
        : await AsyncStorage.getItem(key);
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
    await AsyncStorage.setItem(key, serialized);
  } catch {
    // Ignore storage error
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

function isSafeCustomerRoute(route: unknown): route is string {
  if (typeof route !== 'string') return false;
  return (
    route.startsWith('/cafe/') ||
    route.startsWith('/foodcourt/') ||
    route.startsWith('/orders') ||
    route === '/'
  );
}

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();

  const [permissionStatus, setPermissionStatus] =
    useState<NotificationPermissionState>(
      Platform.OS === 'web' ? 'unsupported' : 'undetermined',
    );
  const [alertsEnabled, setAlertsEnabledState] = useState(true);
  const [soundEnabled, setSoundEnabledState] = useState(true);

  const permissionRef = useRef(permissionStatus);
  const alertsEnabledRef = useRef(alertsEnabled);
  const soundEnabledRef = useRef(soundEnabled);
  const notifiedKeysRef = useRef<Set<string>>(new Set());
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
        const mapped = mapPermissionResponse(requested);
        setPermissionStatus(mapped);
        return mapped;
      } catch {
        return permissionRef.current;
      }
    }, []);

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
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, [refreshPermissionStatus]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        void refreshPermissionStatus();
      }
    });
    return () => sub.remove();
  }, [refreshPermissionStatus]);

  const handleNotificationResponse = useCallback(
    (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const reqId = response.notification.request.identifier;
      if (handledResponseIdsRef.current.has(reqId)) return;
      handledResponseIdsRef.current.add(reqId);

      const route = response.notification.request.content.data?.route;
      if (isSafeCustomerRoute(route)) {
        router.push(route as never);
      }
      if (Platform.OS !== 'web') {
        Notifications.clearLastNotificationResponse();
      }
    },
    [router],
  );

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) {
      handleNotificationResponse(lastResponse);
    }

    const sub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        handleNotificationResponse(response);
      },
    );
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
      // Ignore settings open failure
    }
  }, []);

  const notifyOrderReady = useCallback(async (payload: ReadyAlertPayload) => {
    if (notifiedKeysRef.current.has(payload.uniqueKey)) return;
    notifiedKeysRef.current.add(payload.uniqueKey);

    if (Platform.OS !== 'web') {
      void Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      ).catch(() => {});
    }

    if (
      Platform.OS === 'web' ||
      !alertsEnabledRef.current ||
      permissionRef.current !== 'granted'
    ) {
      return;
    }

    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: payload.title,
          subtitle: payload.subtitle,
          body: payload.body,
          sound: soundEnabledRef.current ? 'default' : false,
          interruptionLevel: 'active',
          data: {
            type: 'order_ready',
            route: payload.route,
          },
        },
        trigger: null,
      });
    } catch {
      // Ignore notification scheduling error
    }
  }, []);

  const sendTestNotification =
    useCallback(async (): Promise<TestNotificationResult> => {
      if (Platform.OS === 'web') {
        return {
          ok: false,
          message:
            'Notification previews work on an iPhone or iOS Simulator, not web preview.',
        };
      }
      if (!alertsEnabledRef.current) {
        return {
          ok: false,
          message: 'Enable Order Alerts above first to preview notifications.',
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
            title: 'Your Order is Ready!',
            subtitle: 'BiteByte Customer',
            body: 'Order #A-12 is ready at the counter. Tap to view your pickup PIN.',
            sound: soundEnabledRef.current ? 'default' : false,
            interruptionLevel: 'active',
            data: { type: 'test' },
          },
          trigger: null,
        });
        return {
          ok: true,
          message: 'Test alert sent! Watch for the banner at the top of your iPhone.',
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Unable to schedule test notification.',
        };
      }
    }, [requestPermissions]);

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
      notifyOrderReady,
      sendTestNotification,
    }),
    [
      alertsEnabled,
      notifyOrderReady,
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
