import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { Badge } from '@/components/ui/Badge';
import { NotificationModal } from '@/components/ui/NotificationModal';
import { PORTAL_META, type AppPortal } from '@/constants/roles';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useNotifications } from '@/hooks/useNotifications';
import { useTheme } from '@/hooks/useTheme';

interface RoleHeaderProps {
  portal: AppPortal;
}

export function RoleHeader({ portal }: RoleHeaderProps) {
  const theme = useTheme();
  const router = useRouter();
  const { user, cafe, signOut } = useAuth();
  const { alertsEnabled, permissionStatus } = useNotifications();
  const [notifOpen, setNotifOpen] = useState(false);
  const meta = PORTAL_META[portal];

  const isAlertsActive = alertsEnabled && permissionStatus === 'granted';
  const needsAttention = alertsEnabled && permissionStatus === 'denied';

  const handleConfirmSignOut = () => {
    Alert.alert('Sign Out', 'Sign out of BiteByte on this device?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: () => {
          void signOut();
        },
      },
    ]);
  };

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
      ]}>
      <View style={styles.left}>
        <Text style={[styles.cafeName, { color: theme.text }]} numberOfLines={1}>
          {cafe?.name || 'BiteByte'}
        </Text>
        <View style={styles.badges}>
          <Badge label={meta.badge} tone="accent" />
          {cafe ? (
            <Badge
              label={cafe.is_open ? 'Open' : 'Closed'}
              tone={cafe.is_open ? 'success' : 'danger'}
              dot
            />
          ) : null}
          {portal === 'stall' && cafe?.token_prefix ? (
            <Badge label={`Token ${cafe.token_prefix}`} tone="neutral" />
          ) : null}
        </View>
        {user ? (
          <Text style={[styles.userLine, { color: theme.textMuted }]} numberOfLines={1}>
            {user.name} • {user.role}
          </Text>
        ) : null}
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Order notifications"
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
              styles.statusDot,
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change password"
          hitSlop={8}
          onPress={() => router.push('/change-password')}
          style={[
            styles.iconBtn,
            { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
          ]}>
          <Ionicons name="key-outline" size={18} color={theme.text} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          hitSlop={8}
          onPress={handleConfirmSignOut}
          style={[
            styles.iconBtn,
            { backgroundColor: theme.dangerSoft, borderColor: theme.border },
          ]}>
          <Ionicons name="log-out-outline" size={18} color={theme.danger} />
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
  header: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  left: {
    flex: 1,
    gap: 6,
  },
  cafeName: {
    fontSize: 18,
    fontWeight: '800',
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  userLine: {
    fontSize: 12,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  statusDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
});
