import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, authApi } from '@/api';
import {
  Badge,
  Button,
  Card,
  ColdStartBanner,
  ScreenContainer,
  TextField,
} from '@/components';
import { API_BASE_URL, IS_API_CONFIGURED } from '@/constants/config';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';

type ServerPingState = 'idle' | 'checking' | 'online' | 'offline';

export default function LoginScreen() {
  const theme = useTheme();
  const { signIn, serverWaking, authNotice, clearAuthNotice } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});

  const [pingState, setPingState] = useState<ServerPingState>('idle');
  const [pingMessage, setPingMessage] = useState<string | null>(null);

  const handleCheckServer = async () => {
    setPingState('checking');
    setPingMessage(null);
    try {
      const health = await authApi.getHealth();
      if (health.status === 'ok') {
        setPingState('online');
        setPingMessage('Backend & database connected');
      } else {
        setPingState('offline');
        setPingMessage(health.error || 'Database unavailable');
      }
    } catch (err) {
      setPingState('offline');
      setPingMessage(
        err instanceof Error ? err.message : 'Unable to reach server',
      );
    }
  };

  const handleSubmit = async () => {
    clearAuthNotice();
    setFormError(null);

    const trimmedEmail = email.trim();
    const nextErrors: { email?: string; password?: string } = {};
    if (!trimmedEmail) {
      nextErrors.email = 'Email address is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address';
    }
    if (!password) {
      nextErrors.password = 'Password is required';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      await signIn(trimmedEmail, password);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
        setFieldErrors({
          email: err.fieldErrors.email,
          password: err.fieldErrors.password,
        });
      } else {
        setFormError('Unable to sign in. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const pingBadge =
    pingState === 'online'
      ? { label: 'Server Online', tone: 'success' as const }
      : pingState === 'offline'
        ? { label: 'Server Issue', tone: 'danger' as const }
        : pingState === 'checking'
          ? { label: 'Checking…', tone: 'warning' as const }
          : { label: 'Check Server', tone: 'neutral' as const };

  return (
    <ScreenContainer scroll keyboardAware>
      <View style={styles.topHeader}>
        <View style={styles.brandRow}>
          <View style={[styles.logoBox, { backgroundColor: theme.primary }]}>
            <Ionicons name="cafe" size={24} color={theme.onPrimary} />
          </View>
          <View>
            <Text style={[styles.brandName, { color: theme.text }]}>BiteByte</Text>
            <Text style={[styles.brandTag, { color: theme.textMuted }]}>
              Cafe & Stall Operations
            </Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Check backend health"
          onPress={() => void handleCheckServer()}
          disabled={pingState === 'checking'}>
          <Badge label={pingBadge.label} tone={pingBadge.tone} dot />
        </Pressable>
      </View>

      <View style={styles.centerContent}>
        {!IS_API_CONFIGURED ? (
          <View
            style={[
              styles.alertBox,
              {
                backgroundColor: theme.dangerSoft,
                borderColor: theme.danger,
              },
            ]}>
            <Ionicons name="warning-outline" size={18} color={theme.danger} />
            <Text style={[styles.alertText, { color: theme.danger }]}>
              EXPO_PUBLIC_API_URL is missing. Set it in iosapp/.env before signing in.
            </Text>
          </View>
        ) : null}

        {authNotice ? (
          <View
            style={[
              styles.alertBox,
              {
                backgroundColor: theme.warningSoft,
                borderColor: theme.warning,
              },
            ]}>
            <Ionicons name="information-circle-outline" size={18} color={theme.warning} />
            <Text style={[styles.alertText, { color: theme.warning }]}>
              {authNotice}
            </Text>
            <Pressable hitSlop={8} onPress={clearAuthNotice}>
              <Ionicons name="close" size={18} color={theme.warning} />
            </Pressable>
          </View>
        ) : null}

        <ColdStartBanner visible={serverWaking} />

        {pingMessage ? (
          <Text
            style={[
              styles.pingNote,
              {
                color: pingState === 'online' ? theme.success : theme.danger,
              },
            ]}>
            {pingMessage}
          </Text>
        ) : null}

        <Card>
          <View style={styles.cardHeader}>
            <Badge label="Staff Sign In" tone="accent" />
            <Text style={[styles.title, { color: theme.text }]}>Welcome back</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              Sign in with your cafe or food court stall staff account. You will be routed automatically by role.
            </Text>
          </View>

          {formError ? (
            <View
              accessibilityRole="alert"
              style={[
                styles.alertBox,
                {
                  backgroundColor: theme.dangerSoft,
                  borderColor: theme.danger,
                },
              ]}>
              <Ionicons name="alert-circle-outline" size={18} color={theme.danger} />
              <Text style={[styles.alertText, { color: theme.danger }]}>
                {formError}
              </Text>
            </View>
          ) : null}

          <View style={styles.form}>
            <TextField
              label="Email Address"
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }
              }}
              placeholder="name@yourcafe.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
              editable={!submitting}
              error={fieldErrors.email}
            />

            <TextField
              label="Password"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              placeholder="Enter your password"
              secureToggle
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="password"
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={() => void handleSubmit()}
              editable={!submitting}
              error={fieldErrors.password}
            />

            <Button
              title={submitting ? 'Signing In…' : 'Sign In'}
              onPress={() => void handleSubmit()}
              loading={submitting}
              disabled={!IS_API_CONFIGURED}
              size="lg"
              fullWidth
              style={styles.submitBtn}
            />
          </View>
        </Card>

        <View
          style={[
            styles.footerBox,
            { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
          ]}>
          <Text style={[styles.footerTitle, { color: theme.textSecondary }]}>
            Supported Staff Roles (v1)
          </Text>
          <Text style={[styles.footerCopy, { color: theme.textMuted }]}>
            Kitchen Staff • Cafe Manager • Cafe Owner • Food Court Stall Team
          </Text>
          <Text style={[styles.envLine, { color: theme.textMuted }]} numberOfLines={1}>
            API: {API_BASE_URL || 'Not configured'}
          </Text>
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  logoBox: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  brandTag: {
    fontSize: 12,
    fontWeight: '600',
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    gap: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  cardHeader: {
    gap: Spacing.xs + 2,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: Spacing.xs,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  form: {
    gap: Spacing.md,
  },
  submitBtn: {
    marginTop: Spacing.xs,
  },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  alertText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  pingNote: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'right',
  },
  footerBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  footerTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  footerCopy: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  envLine: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
});
