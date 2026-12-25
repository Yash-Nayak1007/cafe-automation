import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, ownerApi } from '@/api';
import { Button } from '@/components/ui/Button';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { SheetModal } from '@/components/ui/SheetModal';
import { SwitchRow } from '@/components/ui/SwitchRow';
import { TextField } from '@/components/ui/TextField';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { StaffRole, User } from '@/types/api';

interface StaffFormModalProps {
  visible: boolean;
  editing: User | null;
  isProtectedLastOwner: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function StaffFormModal({
  visible,
  editing,
  isProtectedLastOwner,
  onClose,
  onSaved,
}: StaffFormModalProps) {
  const theme = useTheme();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRole>('staff');
  const [isActive, setIsActive] = useState(true);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!visible) return;
    setFormError(null);
    setFieldErrors({});
    if (editing) {
      setName(editing.name ?? '');
      setEmail(editing.email ?? '');
      setPassword('');
      setRole(
        editing.role === 'owner' || editing.role === 'manager'
          ? editing.role
          : 'staff',
      );
      setIsActive(Boolean(editing.is_active));
    } else {
      setName('');
      setEmail('');
      setPassword('');
      setRole('staff');
      setIsActive(true);
    }
  }, [editing, visible]);

  const handleSave = async () => {
    setFormError(null);
    const nextErrors: Record<string, string> = {};
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName) nextErrors.name = 'Full name is required';
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'Valid email is required';
    }
    if (!editing && (!password || password.length < 6)) {
      nextErrors.password = 'Password must be at least 6 characters';
    }
    if (editing && password && password.length < 6) {
      nextErrors.password = 'New password must be at least 6 characters';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      if (editing) {
        await ownerApi.updateStaff(editing.user_id, {
          name: trimmedName,
          email: trimmedEmail,
          role,
          is_active: isActive,
          ...(password ? { password } : {}),
        });
      } else {
        await ownerApi.createStaff({
          name: trimmedName,
          email: trimmedEmail,
          password,
          role,
          is_active: isActive,
        });
      }
      onClose();
      await onSaved();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
        setFieldErrors(err.fieldErrors);
      } else {
        setFormError('Failed to save team member');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={editing ? `Edit ${editing.name}` : 'Add Team Member'}
      footer={
        <>
          <Button
            title="Cancel"
            variant="outline"
            onPress={onClose}
            style={styles.flex}
          />
          <Button
            title={editing ? 'Save Changes' : 'Create User'}
            onPress={() => void handleSave()}
            loading={saving}
            style={styles.flex}
          />
        </>
      }>
      {formError ? (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
          ]}>
          <Text style={[styles.errorText, { color: theme.danger }]}>
            {formError}
          </Text>
        </View>
      ) : null}

      {editing && isProtectedLastOwner ? (
        <View
          style={[
            styles.warnBox,
            { backgroundColor: theme.warningSoft, borderColor: theme.warning },
          ]}>
          <Ionicons name="shield-outline" size={18} color={theme.warning} />
          <Text style={[styles.warnText, { color: theme.warning }]}>
            Last active owner account — role demotion and deactivation are blocked.
          </Text>
        </View>
      ) : null}

      <TextField
        label="Full Name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Priya Nair"
        error={fieldErrors.name}
      />

      <TextField
        label="Email Address"
        value={email}
        onChangeText={setEmail}
        placeholder="staff@yourcafe.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        error={fieldErrors.email}
      />

      <TextField
        label={
          editing
            ? 'New Password (leave blank to keep current)'
            : 'Password'
        }
        value={password}
        onChangeText={setPassword}
        placeholder="Minimum 6 characters"
        secureToggle
        autoCapitalize="none"
        autoCorrect={false}
        error={fieldErrors.password}
      />

      <View style={styles.group}>
        <Text style={[styles.label, { color: theme.text }]}>Role</Text>
        <ChipSelector
          value={role}
          onChange={(next) => {
            if (!isProtectedLastOwner) setRole(next);
          }}
          options={[
            { value: 'staff', label: 'Kitchen Staff' },
            { value: 'manager', label: 'Manager' },
            { value: 'owner', label: 'Owner' },
          ]}
        />
      </View>

      <SwitchRow
        label="Account Active"
        description="Inactive users cannot sign in."
        value={isActive}
        disabled={Boolean(editing && isProtectedLastOwner)}
        onValueChange={setIsActive}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  group: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  warnBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  warnText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
});
