import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SheetModal } from '@/components/ui/SheetModal';
import { SwitchRow } from '@/components/ui/SwitchRow';
import { type BadgeTone } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import type { NotificationPermissionState } from '@/context/NotificationContext';
import { useNotifications } from '@/hooks/useNotifications';
import { useTheme } from '@/hooks/useTheme';

interface NotificationModalProps {
  visible: boolean;
  onClose: () => void;
}

const PERMISSION_META: Record<
  NotificationPermissionState,
  { label: string; tone: BadgeTone; detail: string }
> = {
  granted: {
    label: 'Allowed on iPhone',
    tone: 'success',
    detail: 'BiteByte Customer will alert you with an iOS banner when your food is ready.',
  },
  undetermined: {
    label: 'Permission Needed',
    tone: 'warning',
    detail: 'Allow iOS notifications so BiteByte Customer can notify you as soon as your order hits Ready.',
  },
  denied: {
    label: 'Blocked in Settings',
    tone: 'danger',
    detail: 'Notifications are disabled in iOS Settings > BiteByte Customer > Notifications.',
  },
  unsupported: {
    label: 'Web Preview',
    tone: 'neutral',
    detail: 'Native iOS banners are available when running on an iPhone or iOS Simulator.',
  },
};

export function NotificationModal({ visible, onClose }: NotificationModalProps) {
  const theme = useTheme();
  const {
    permissionStatus,
    alertsEnabled,
    soundEnabled,
    setAlertsEnabled,
    setSoundEnabled,
    requestPermissions,
    openSystemSettings,
    sendTestNotification,
  } = useNotifications();

  const [requesting, setRequesting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  const meta = PERMISSION_META[permissionStatus];

  const handleRequestPermission = async () => {
    setRequesting(true);
    setFeedback(null);
    try {
      const next = await requestPermissions();
      if (next === 'granted') {
        setFeedback({ ok: true, text: 'Order-ready alerts enabled on your iPhone.' });
      } else if (next === 'denied') {
        setFeedback({
          ok: false,
          text: 'Permission denied. Use Open iOS Settings below to allow alerts.',
        });
      }
    } finally {
      setRequesting(false);
    }
  };

  const handleSendTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await sendTestNotification();
      setFeedback({ ok: res.ok, text: res.message });
    } finally {
      setTesting(false);
    }
  };

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Order Ready Alerts"
      subtitle="Get notified the moment your order moves to Ready">
      <View style={styles.container}>
        <Card>
          <View style={styles.headerRow}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              iOS Permission
            </Text>
            <Badge label={meta.label} tone={meta.tone} dot />
          </View>
          <Text style={[styles.desc, { color: theme.textSecondary }]}>
            {meta.detail}
          </Text>

          {permissionStatus === 'undetermined' ? (
            <Button
              title="Allow Notifications"
              onPress={handleRequestPermission}
              loading={requesting}
              leftIcon={
                <Ionicons name="notifications-outline" size={18} color="#FFFFFF" />
              }
              fullWidth
            />
          ) : null}

          {permissionStatus === 'denied' ? (
            <Button
              title="Open iOS Settings"
              variant="secondary"
              onPress={() => {
                void openSystemSettings();
              }}
              leftIcon={
                <Ionicons name="settings-outline" size={18} color={theme.text} />
              }
              fullWidth
            />
          ) : null}
        </Card>

        <View style={styles.switches}>
          <SwitchRow
            label="Order Ready Alerts"
            description="Show an iPhone banner whenever your tracked cafe or stall order is ready"
            value={alertsEnabled}
            onValueChange={(next) => {
              setFeedback(null);
              void setAlertsEnabled(next);
            }}
          />
          <SwitchRow
            label="Alert Sound"
            description="Play a chime along with vibration when food is ready for pickup"
            value={soundEnabled}
            disabled={!alertsEnabled}
            onValueChange={(next) => {
              setFeedback(null);
              void setSoundEnabled(next);
            }}
          />
        </View>

        <Card>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Preview Ready Alert
          </Text>
          <Text style={[styles.desc, { color: theme.textSecondary }]}>
            Test how pickup notifications look and sound on this device.
          </Text>
          <Button
            title="Send Test Alert"
            variant="outline"
            onPress={handleSendTest}
            loading={testing}
            leftIcon={
              <Ionicons name="paper-plane-outline" size={18} color={theme.primary} />
            }
            fullWidth
          />
          {feedback ? (
            <View
              style={[
                styles.feedbackBox,
                {
                  backgroundColor: feedback.ok
                    ? theme.successSoft
                    : theme.warningSoft,
                },
              ]}>
              <Text
                style={[
                  styles.feedbackText,
                  { color: feedback.ok ? theme.success : theme.warning },
                ]}>
                {feedback.text}
              </Text>
            </View>
          ) : null}
        </Card>

        <Card elevated>
          <View style={styles.noteHeader}>
            <Ionicons
              name="information-circle-outline"
              size={18}
              color={theme.info}
            />
            <Text style={[styles.noteTitle, { color: theme.text }]}>
              Active Order Tracking
            </Text>
          </View>
          <Text style={[styles.desc, { color: theme.textSecondary }]}>
            Keep your order tracking screen open or active in the app so BiteByte Customer detects status updates automatically and triggers local iPhone alerts.
          </Text>
        </Card>
      </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  desc: {
    fontSize: 13,
    lineHeight: 19,
  },
  switches: {
    gap: Spacing.sm,
  },
  feedbackBox: {
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  noteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  noteTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
});
