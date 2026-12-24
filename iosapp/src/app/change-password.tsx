import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { ApiClientError, authApi } from '@/api';
import {
  Button,
  Card,
  ColdStartBanner,
  ScreenContainer,
  TextField,
} from '@/components';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';

export default function ChangePasswordScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { user, serverWaking } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    current_password?: string;
    new_password?: string;
    confirm_password?: string;
  }>({});

  const handleSave = async () => {
    setFormError(null);
    const nextErrors: {
      current_password?: string;
      new_password?: string;
      confirm_password?: string;
    } = {};

    if (!currentPassword) {
      nextErrors.current_password = 'Current password is required';
    }
    if (!newPassword || newPassword.length < 6) {
      nextErrors.new_password = 'New password must be at least 6 characters';
    }
    if (newPassword !== confirmPassword) {
      nextErrors.confirm_password = 'Passwords do not match';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const res = await authApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      Alert.alert('Success', res.message || 'Password updated successfully.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
        setFieldErrors({
          current_password: err.fieldErrors.current_password,
          new_password: err.fieldErrors.new_password,
        });
      } else {
        setFormError('Unable to update password. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer scroll keyboardAware>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={10}
          onPress={() => router.back()}
          style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={theme.text} />
          <Text style={[styles.backText, { color: theme.text }]}>Back</Text>
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>
          Change Password
        </Text>
        <View style={styles.spacer} />
      </View>

      <ColdStartBanner visible={serverWaking} />

      <Card>
        <Text style={[styles.accountLine, { color: theme.textSecondary }]}>
          Signed in as <Text style={{ fontWeight: '700', color: theme.text }}>{user?.email}</Text>
        </Text>

        {formError ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
            ]}>
            <Text style={[styles.errorText, { color: theme.danger }]}>{formError}</Text>
          </View>
        ) : null}

        <TextField
          label="Current Password"
          value={currentPassword}
          onChangeText={setCurrentPassword}
          secureToggle
          autoCapitalize="none"
          autoCorrect={false}
          error={fieldErrors.current_password}
        />

        <TextField
          label="New Password"
          value={newPassword}
          onChangeText={setNewPassword}
          placeholder="Minimum 6 characters"
          secureToggle
          autoCapitalize="none"
          autoCorrect={false}
          error={fieldErrors.new_password}
        />

        <TextField
          label="Confirm New Password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureToggle
          autoCapitalize="none"
          autoCorrect={false}
          error={fieldErrors.confirm_password}
        />

        <Button
          title="Update Password"
          onPress={() => void handleSave()}
          loading={submitting}
          size="lg"
          fullWidth
        />
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minWidth: 64,
  },
  backText: {
    fontSize: 16,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  spacer: {
    minWidth: 64,
  },
  accountLine: {
    fontSize: 13,
  },
  errorBox: {
    padding: Spacing.md,
    borderRadius: 10,
    borderWidth: 1,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
