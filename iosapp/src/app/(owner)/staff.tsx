import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, ownerApi } from '@/api';
import {
  Badge,
  Button,
  Card,
  ChipSelector,
  ColdStartBanner,
  EmptyState,
  ErrorState,
  LoadingState,
  RoleHeader,
  ScreenContainer,
  StaffFormModal,
} from '@/components';
import { formatDateTime } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useDebounce } from '@/hooks/useDebounce';
import { useTheme } from '@/hooks/useTheme';
import type { StaffRole, User } from '@/types/api';

type ActiveFilter = '' | 'true' | 'false';

export default function OwnerStaffScreen() {
  const theme = useTheme();
  const { serverWaking } = useAuth();

  const [users, setUsers] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [roleFilter, setRoleFilter] = useState<StaffRole | ''>('');
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  const loadStaff = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const res = await ownerApi.listStaff({
          role: roleFilter,
          is_active:
            activeFilter === ''
              ? undefined
              : activeFilter === 'true',
          search: debouncedSearch,
          limit: 100,
          offset: 0,
        });
        setUsers(res.users ?? []);
        setTotal(res.total ?? 0);
        setError(null);
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Failed to load staff roster',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeFilter, debouncedSearch, roleFilter],
  );

  useEffect(() => {
    void loadStaff(false);
  }, [loadStaff]);

  const activeOwnersCount = useMemo(
    () => users.filter((u) => u.role === 'owner' && u.is_active).length,
    [users],
  );

  const isProtectedLastOwner = (u: User) =>
    u.role === 'owner' && u.is_active && activeOwnersCount <= 1;

  const openCreate = () => {
    setEditingUser(null);
    setModalOpen(true);
  };

  const openEdit = (u: User) => {
    setEditingUser(u);
    setModalOpen(true);
  };

  const confirmDelete = (u: User) => {
    if (isProtectedLastOwner(u)) {
      Alert.alert(
        'Protected Account',
        'Cannot delete the last active owner of the cafe.',
      );
      return;
    }
    Alert.alert(
      `Remove ${u.name}?`,
      'This permanently deletes the user account from this cafe.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete User',
          style: 'destructive',
          onPress: () => {
            void ownerApi
              .deleteStaff(u.user_id)
              .then(() => loadStaff(false))
              .catch((err) => {
                Alert.alert(
                  'Delete Failed',
                  err instanceof ApiClientError
                    ? err.message
                    : 'Unable to delete user',
                );
              });
          },
        },
      ],
    );
  };

  if (loading && users.length === 0) {
    return (
      <ScreenContainer edges={['top', 'left', 'right']}>
        <RoleHeader portal="owner" />
        <LoadingState
          message="Loading team roster…"
          serverWaking={serverWaking}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      edges={['top', 'left', 'right']}
      scroll
      refreshing={refreshing}
      onRefresh={() => void loadStaff(true)}>
      <RoleHeader portal="owner" />
      <ColdStartBanner visible={serverWaking} />

      <View style={styles.topRow}>
        <View style={styles.topCopy}>
          <Text style={[styles.title, { color: theme.text }]}>
            Staff & Roles ({total})
          </Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>
            Create, edit, activate, or remove owners, managers, and kitchen staff.
          </Text>
        </View>
        <Button
          title="Add"
          size="sm"
          onPress={openCreate}
          leftIcon={<Ionicons name="person-add-outline" size={16} color={theme.onPrimary} />}
        />
      </View>

      <View
        style={[
          styles.searchRow,
          { backgroundColor: theme.surface, borderColor: theme.borderStrong },
        ]}>
        <Ionicons name="search" size={18} color={theme.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search name or email…"
          placeholderTextColor={theme.textMuted}
          style={[styles.searchInput, { color: theme.text }]}
          clearButtonMode="while-editing"
        />
      </View>

      <ChipSelector
        value={roleFilter}
        onChange={setRoleFilter}
        options={[
          { value: '', label: 'All Roles' },
          { value: 'owner', label: 'Owner' },
          { value: 'manager', label: 'Manager' },
          { value: 'staff', label: 'Staff' },
        ]}
      />

      <ChipSelector
        value={activeFilter}
        onChange={setActiveFilter}
        options={[
          { value: '', label: 'All Statuses' },
          { value: 'true', label: 'Active' },
          { value: 'false', label: 'Inactive' },
        ]}
      />

      {error && users.length === 0 ? (
        <ErrorState
          title="Could Not Load Staff"
          message={error}
          onRetry={() => void loadStaff(true)}
        />
      ) : users.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title="No matching team members"
          description="Try clearing your search or role filters."
        />
      ) : (
        <View style={styles.list}>
          {users.map((u) => {
            const lastOwner = isProtectedLastOwner(u);
            const roleTone =
              u.role === 'owner'
                ? 'accent'
                : u.role === 'manager'
                  ? 'info'
                  : 'neutral';
            return (
              <Card key={u.user_id} style={styles.userCard}>
                <View style={styles.userTop}>
                  <View style={styles.userInfo}>
                    <Text style={[styles.userName, { color: theme.text }]}>
                      {u.name}
                    </Text>
                    <Text style={[styles.userEmail, { color: theme.textSecondary }]}>
                      {u.email}
                    </Text>
                  </View>
                  <View style={styles.badgesCol}>
                    <Badge label={u.role} tone={roleTone} />
                    <Badge
                      label={u.is_active ? 'Active' : 'Inactive'}
                      tone={u.is_active ? 'success' : 'danger'}
                      dot
                    />
                  </View>
                </View>

                <Text style={[styles.userMeta, { color: theme.textMuted }]}>
                  Joined {formatDateTime(u.created_at)}
                  {u.last_login_at
                    ? ` • Last login ${formatDateTime(u.last_login_at)}`
                    : ''}
                </Text>

                <View style={styles.actionsRow}>
                  <Button
                    title="Edit"
                    size="sm"
                    variant="outline"
                    onPress={() => openEdit(u)}
                    leftIcon={
                      <Ionicons
                        name="create-outline"
                        size={14}
                        color={theme.text}
                      />
                    }
                  />
                  <Button
                    title={lastOwner ? 'Last Owner' : 'Delete'}
                    size="sm"
                    variant="ghost"
                    disabled={lastOwner}
                    onPress={() => confirmDelete(u)}
                    leftIcon={
                      <Ionicons
                        name={lastOwner ? 'shield-checkmark-outline' : 'trash-outline'}
                        size={14}
                        color={lastOwner ? theme.textMuted : theme.danger}
                      />
                    }
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}

      <StaffFormModal
        visible={modalOpen}
        editing={editingUser}
        isProtectedLastOwner={
          editingUser ? isProtectedLastOwner(editingUser) : false
        }
        onClose={() => setModalOpen(false)}
        onSaved={() => loadStaff(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  topCopy: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
  },
  sub: {
    fontSize: 12,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.md,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: Spacing.sm,
  },
  list: {
    gap: Spacing.sm + 2,
  },
  userCard: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  userTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  userInfo: {
    flex: 1,
    gap: 2,
  },
  userName: {
    fontSize: 16,
    fontWeight: '800',
  },
  userEmail: {
    fontSize: 13,
  },
  badgesCol: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'flex-end',
  },
  userMeta: {
    fontSize: 11,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
});
