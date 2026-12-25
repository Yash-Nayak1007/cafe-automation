import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { NotificationModal } from '@/components/ui/NotificationModal';
import { Radius, Spacing } from '@/constants/theme';
import { useNotifications } from '@/hooks/useNotifications';
import { useTheme } from '@/hooks/useTheme';

interface HeaderBarProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  rightSlot?: React.ReactNode;
}

export function HeaderBar({
  title,
  subtitle,
  showBack = false,
  rightSlot,
}: HeaderBarProps) {
  const theme = useTheme();
  const router = useRouter();
  const { alertsEnabled, permissionStatus } = useNotifications();
  const [notifOpen, setNotifOpen] = useState(false);

  const isAlertsActive = alertsEnabled && permissionStatus === 'granted';
  const needsAttention = alertsEnabled && permissionStatus === 'denied';

  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}>
      <View style={styles.left}>
        {showBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={8}
            onPress={() => router.back()}
            style={[
              styles.iconBtn,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
              },
            ]}>
            <Ionicons name="arrow-back" size={18} color={theme.text} />
          </Pressable>
        ) : (
          <View
            style={[
              styles.logoBadge,
              { backgroundColor: theme.primarySoft },
            ]}>
            <Ionicons name="cafe" size={18} color={theme.primary} />
          </View>
        )}

        <View style={styles.copy}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[styles.subtitle, { color: theme.textSecondary }]}
              numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.actions}>
        {rightSlot}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Order ready notifications"
          hitSlop={8}
          onPress={() => setNotifOpen(true)}
          style={[
            styles.iconBtn,
            {
              backgroundColor: isAlertsActive
                ? theme.primarySoft
                : theme.surfaceElevated,
              borderColor: theme.border,
            },
          ]}>
          <Ionicons
            name={alertsEnabled ? 'notifications-outline' : 'notifications-off-outline'}
            size={18}
            color={isAlertsActive ? theme.primary : theme.text}
          />
          <View
            style={[
              styles.dot,
              {
                backgroundColor: isAlertsActive
                  ? theme.success
                  : needsAttention
                    ? theme.danger
                    : theme.warning,
                borderColor: theme.surface,
              },
            ]}
          />
        </Pressable>
      </View>

      <NotificationModal
        visible={notifOpen}
        onClose={() => setNotifOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
  },
  logoBadge: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dot: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
});
