import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SheetModal } from '@/components/ui/SheetModal';
import { SwitchRow } from '@/components/ui/SwitchRow';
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
    detail: 'iOS banners and notification sounds are enabled for BiteByte.',
  },
  undetermined: {
    label: 'Permission Needed',
    tone: 'warning',
    detail: 'Allow iOS notifications so BiteByte can alert you when new orders arrive.',
  },
  denied: {
    label: 'Blocked in Settings',
    tone: 'danger',
    detail: 'Notifications were denied. Enable them in iOS Settings > BiteByte > Notifications.',
  },
  unsupported: {
    label: 'Web Preview',
    tone: 'neutral',
    detail: 'Native iOS notification permissions are available when running on iPhone.',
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

  const permMeta = PERMISSION_META[permissionStatus];

  const handleRequestPermission = async () => {
    setRequesting(true);
    setFeedback(null);
    try {
      const next = await requestPermissions();
      if (next === 'granted') {
        setFeedback({ ok: true, text: 'iOS notifications enabled.' });
      } else if (next === 'denied') {
        setFeedback({
          ok: false,
          text: 'Permission denied. Use Open iOS Settings below to allow notifications.',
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
      const result = await sendTestNotification();
      setFeedback({ ok: result.ok, text: result.message });
    } finally {
      setTesting(false);
    }
  };

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Order Notifications"
      subtitle="Configure iPhone banners & sounds for incoming orders">
      <View style={styles.container}>
        <Card>
          <View style={styles.permHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              iOS Permission
            </Text>
            <Badge label={permMeta.label} tone={permMeta.tone} dot />
          </View>
          <Text style={[styles.desc, { color: theme.textSecondary }]}>
            {permMeta.detail}
          </Text>

          {permissionStatus === 'undetermined' ? (
            <Button
              title="Allow iOS Notifications"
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
            label="Order Alerts"
            description="Notify with an iOS banner whenever new orders arrive on live boards"
            value={alertsEnabled}
            onValueChange={(next) => {
              setFeedback(null);
              void setAlertsEnabled(next);
            }}
          />
          <SwitchRow
            label="Alert Sound"
            description="Play the default iPhone notification sound for incoming orders"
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
            Test on This iPhone
          </Text>
          <Text style={[styles.desc, { color: theme.textSecondary }]}>
            Send an immediate sample order alert to check how BiteByte banners look and sound while the app is open.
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
            <Ionicons name="information-circle-outline" size={18} color={theme.info} />
            <Text style={[styles.noteTitle, { color: theme.text }]}>
              How Delivery Works
            </Text>
          </View>
          <Text style={[styles.desc, { color: theme.textSecondary }]}>
            BiteByte triggers instant local iPhone notifications as your live queue polls in the background of an active session. Remote APNs push while the app is completely closed requires adding a staff device-token endpoint to the Flask backend later.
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
  permHeader: {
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
