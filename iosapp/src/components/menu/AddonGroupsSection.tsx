import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, type ScopedMenuApi } from '@/api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SheetModal } from '@/components/ui/SheetModal';
import { EmptyState } from '@/components/ui/StateViews';
import { SwitchRow } from '@/components/ui/SwitchRow';
import { TextField } from '@/components/ui/TextField';
import { formatCurrency } from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Addon, AddonGroup } from '@/types/api';

interface AddonGroupsSectionProps {
  addonGroups: AddonGroup[];
  menuApi: ScopedMenuApi;
  currency: string;
  onChanged: () => Promise<void>;
}

export function AddonGroupsSection({
  addonGroups,
  menuApi,
  currency,
  onChanged,
}: AddonGroupsSectionProps) {
  const theme = useTheme();

  // Group Modal state
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<AddonGroup | null>(null);
  const [groupName, setGroupName] = useState('');
  const [minSelect, setMinSelect] = useState('0');
  const [maxSelect, setMaxSelect] = useState('1');
  const [savingGroup, setSavingGroup] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  // Addon Modal state
  const [addonModalOpen, setAddonModalOpen] = useState(false);
  const [targetGroup, setTargetGroup] = useState<AddonGroup | null>(null);
  const [editingAddon, setEditingAddon] = useState<Addon | null>(null);
  const [addonName, setAddonName] = useState('');
  const [addonPrice, setAddonPrice] = useState('0');
  const [addonAvailable, setAddonAvailable] = useState(true);
  const [savingAddon, setSavingAddon] = useState(false);
  const [addonError, setAddonError] = useState<string | null>(null);

  const [busyToggleId, setBusyToggleId] = useState<number | null>(null);

  const openCreateGroup = () => {
    setEditingGroup(null);
    setGroupName('');
    setMinSelect('0');
    setMaxSelect('1');
    setGroupError(null);
    setGroupModalOpen(true);
  };

  const openEditGroup = (group: AddonGroup) => {
    setEditingGroup(group);
    setGroupName(group.name);
    setMinSelect(String(group.min_select ?? 0));
    setMaxSelect(String(group.max_select ?? 1));
    setGroupError(null);
    setGroupModalOpen(true);
  };

  const handleSaveGroup = async () => {
    setGroupError(null);
    const trimmed = groupName.trim();
    const minVal = Number(minSelect || 0);
    const maxVal = Number(maxSelect || 1);
    if (!trimmed) {
      setGroupError('Group name is required.');
      return;
    }
    if (!Number.isInteger(minVal) || minVal < 0) {
      setGroupError('Min select must be 0 or greater.');
      return;
    }
    if (!Number.isInteger(maxVal) || maxVal < 1 || maxVal < minVal) {
      setGroupError('Max select must be at least 1 and >= Min select.');
      return;
    }

    setSavingGroup(true);
    try {
      const payload = {
        name: trimmed,
        min_select: minVal,
        max_select: maxVal,
      };
      if (editingGroup) {
        await menuApi.updateAddonGroup(editingGroup.group_id, payload);
      } else {
        await menuApi.createAddonGroup(payload);
      }
      setGroupModalOpen(false);
      await onChanged();
    } catch (err) {
      setGroupError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to save add-on group',
      );
    } finally {
      setSavingGroup(false);
    }
  };

  const openCreateAddon = (group: AddonGroup) => {
    setTargetGroup(group);
    setEditingAddon(null);
    setAddonName('');
    setAddonPrice('0');
    setAddonAvailable(true);
    setAddonError(null);
    setAddonModalOpen(true);
  };

  const openEditAddon = (group: AddonGroup, addon: Addon) => {
    setTargetGroup(group);
    setEditingAddon(addon);
    setAddonName(addon.name);
    setAddonPrice(String(addon.price ?? 0));
    setAddonAvailable(Boolean(addon.is_available));
    setAddonError(null);
    setAddonModalOpen(true);
  };

  const handleSaveAddon = async () => {
    setAddonError(null);
    const trimmed = addonName.trim();
    const numPrice = Number(addonPrice || 0);
    if (!trimmed) {
      setAddonError('Add-on name is required.');
      return;
    }
    if (Number.isNaN(numPrice) || numPrice < 0) {
      setAddonError('Price must be 0 or greater.');
      return;
    }

    setSavingAddon(true);
    try {
      const payload = {
        name: trimmed,
        price: numPrice,
        is_available: addonAvailable,
      };
      if (editingAddon) {
        await menuApi.updateAddon(editingAddon.addon_id, payload);
      } else if (targetGroup) {
        await menuApi.addAddonToGroup(targetGroup.group_id, payload);
      }
      setAddonModalOpen(false);
      await onChanged();
    } catch (err) {
      setAddonError(
        err instanceof ApiClientError ? err.message : 'Failed to save add-on',
      );
    } finally {
      setSavingAddon(false);
    }
  };

  const handleToggleAddon = async (addon: Addon) => {
    setBusyToggleId(addon.addon_id);
    try {
      await menuApi.toggleAddonAvailability(addon.addon_id, !addon.is_available);
      await onChanged();
    } catch (err) {
      Alert.alert(
        'Stock Update Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Unable to update add-on stock',
      );
    } finally {
      setBusyToggleId(null);
    }
  };

  const confirmDeleteGroup = (group: AddonGroup) => {
    Alert.alert(
      `Delete "${group.name}"?`,
      'This removes the add-on group from future orders (past orders keep snapshots).',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Group',
          style: 'destructive',
          onPress: () => {
            void menuApi
              .deleteAddonGroup(group.group_id)
              .then(() => onChanged())
              .catch((err) => {
                Alert.alert(
                  'Delete Failed',
                  err instanceof ApiClientError
                    ? err.message
                    : 'Unable to delete group',
                );
              });
          },
        },
      ],
    );
  };

  const confirmDeleteAddon = (addon: Addon) => {
    Alert.alert(`Delete "${addon.name}"?`, 'Remove this add-on option?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void menuApi
            .deleteAddon(addon.addon_id)
            .then(() => onChanged())
            .catch((err) => {
              Alert.alert(
                'Delete Failed',
                err instanceof ApiClientError
                  ? err.message
                  : 'Unable to delete add-on',
              );
            });
        },
      },
    ]);
  };

  return (
    <View style={styles.section}>
      <View style={styles.topRow}>
        <View style={styles.topCopy}>
          <Text style={[styles.heading, { color: theme.text }]}>
            Add-on Groups ({addonGroups.length})
          </Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>
            Create option groups like Milk Choice or Toppings.
          </Text>
        </View>
        <Button
          title="New Group"
          size="sm"
          onPress={openCreateGroup}
          leftIcon={<Ionicons name="add" size={16} color={theme.onPrimary} />}
        />
      </View>

      {addonGroups.length === 0 ? (
        <EmptyState
          icon="options-outline"
          title="No add-on groups yet"
          description="Create an add-on group to offer milk choices, extra shots, or toppings."
          actionLabel="Create Add-on Group"
          onAction={openCreateGroup}
        />
      ) : (
        <View style={styles.list}>
          {addonGroups.map((group) => (
            <Card key={group.group_id} style={styles.groupCard}>
              <View style={styles.groupHeader}>
                <View style={styles.groupInfo}>
                  <View style={styles.groupTitleRow}>
                    <Text style={[styles.groupName, { color: theme.text }]}>
                      {group.name}
                    </Text>
                    <Badge
                      label={`Select ${group.min_select}–${group.max_select}`}
                      tone="neutral"
                    />
                  </View>
                  <Text style={[styles.groupSub, { color: theme.textMuted }]}>
                    {group.addons?.length ?? 0} option(s)
                  </Text>
                </View>
              </View>

              <View style={styles.groupActions}>
                <Button
                  title="Add Option"
                  size="sm"
                  variant="secondary"
                  onPress={() => openCreateAddon(group)}
                  leftIcon={<Ionicons name="add" size={14} color={theme.text} />}
                />
                <Button
                  title="Edit"
                  size="sm"
                  variant="outline"
                  onPress={() => openEditGroup(group)}
                />
                <Button
                  title="Delete"
                  size="sm"
                  variant="ghost"
                  onPress={() => confirmDeleteGroup(group)}
                  leftIcon={
                    <Ionicons name="trash-outline" size={14} color={theme.danger} />
                  }
                />
              </View>

              {(group.addons ?? []).length === 0 ? (
                <Text style={[styles.emptyAddons, { color: theme.textMuted }]}>
                  No options in this group yet.
                </Text>
              ) : (
                <View style={styles.addonsList}>
                  {(group.addons ?? []).map((addon) => {
                    const toggling = busyToggleId === addon.addon_id;
                    return (
                      <View
                        key={addon.addon_id}
                        style={[
                          styles.addonRow,
                          {
                            backgroundColor: theme.surfaceElevated,
                            borderColor: theme.border,
                          },
                        ]}>
                        <View style={styles.addonInfo}>
                          <Text style={[styles.addonName, { color: theme.text }]}>
                            {addon.name}
                          </Text>
                          <Text style={[styles.addonPrice, { color: theme.textSecondary }]}>
                            +{formatCurrency(addon.price, currency)}
                          </Text>
                        </View>

                        <View style={styles.addonControls}>
                          <Pressable
                            disabled={toggling}
                            onPress={() => void handleToggleAddon(addon)}
                            style={{ opacity: toggling ? 0.6 : 1 }}>
                            <Badge
                              label={addon.is_available ? 'In Stock' : 'Out'}
                              tone={addon.is_available ? 'success' : 'danger'}
                            />
                          </Pressable>
                          <Pressable
                            accessibilityLabel={`Edit ${addon.name}`}
                            hitSlop={8}
                            onPress={() => openEditAddon(group, addon)}
                            style={[
                              styles.iconBtn,
                              { backgroundColor: theme.surface },
                            ]}>
                            <Ionicons
                              name="create-outline"
                              size={16}
                              color={theme.text}
                            />
                          </Pressable>
                          <Pressable
                            accessibilityLabel={`Delete ${addon.name}`}
                            hitSlop={8}
                            onPress={() => confirmDeleteAddon(addon)}
                            style={[
                              styles.iconBtn,
                              { backgroundColor: theme.dangerSoft },
                            ]}>
                            <Ionicons
                              name="trash-outline"
                              size={16}
                              color={theme.danger}
                            />
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </Card>
          ))}
        </View>
      )}

      {/* Group Form Modal */}
      <SheetModal
        visible={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        title={editingGroup ? 'Edit Add-on Group' : 'New Add-on Group'}
        footer={
          <>
            <Button
              title="Cancel"
              variant="outline"
              onPress={() => setGroupModalOpen(false)}
              style={styles.flex}
            />
            <Button
              title="Save Group"
              onPress={() => void handleSaveGroup()}
              loading={savingGroup}
              style={styles.flex}
            />
          </>
        }>
        {groupError ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
            ]}>
            <Text style={[styles.errorText, { color: theme.danger }]}>
              {groupError}
            </Text>
          </View>
        ) : null}

        <TextField
          label="Group Name"
          value={groupName}
          onChangeText={setGroupName}
          placeholder="e.g. Milk Choice"
        />

        <View style={styles.twoCol}>
          <View style={styles.flex}>
            <TextField
              label="Min Select"
              value={minSelect}
              onChangeText={(t) => setMinSelect(t.replace(/\D/g, ''))}
              keyboardType="number-pad"
            />
          </View>
          <View style={styles.flex}>
            <TextField
              label="Max Select"
              value={maxSelect}
              onChangeText={(t) => setMaxSelect(t.replace(/\D/g, ''))}
              keyboardType="number-pad"
            />
          </View>
        </View>
      </SheetModal>

      {/* Add-on Form Modal */}
      <SheetModal
        visible={addonModalOpen}
        onClose={() => setAddonModalOpen(false)}
        title={
          editingAddon
            ? `Edit ${editingAddon.name}`
            : `New Option in ${targetGroup?.name ?? ''}`
        }
        footer={
          <>
            <Button
              title="Cancel"
              variant="outline"
              onPress={() => setAddonModalOpen(false)}
              style={styles.flex}
            />
            <Button
              title="Save Option"
              onPress={() => void handleSaveAddon()}
              loading={savingAddon}
              style={styles.flex}
            />
          </>
        }>
        {addonError ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
            ]}>
            <Text style={[styles.errorText, { color: theme.danger }]}>
              {addonError}
            </Text>
          </View>
        ) : null}

        <TextField
          label="Option Name"
          value={addonName}
          onChangeText={setAddonName}
          placeholder="e.g. Oat Milk"
        />

        <TextField
          label="Extra Price"
          value={addonPrice}
          onChangeText={setAddonPrice}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />

        <SwitchRow
          label="Currently in stock"
          value={addonAvailable}
          onValueChange={setAddonAvailable}
        />
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  section: {
    gap: Spacing.md,
  },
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
  heading: {
    fontSize: 17,
    fontWeight: '800',
  },
  sub: {
    fontSize: 12,
  },
  list: {
    gap: Spacing.md,
  },
  groupCard: {
    padding: Spacing.md,
    gap: Spacing.sm + 2,
  },
  groupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  groupInfo: {
    flex: 1,
    gap: 4,
  },
  groupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  groupName: {
    fontSize: 16,
    fontWeight: '800',
  },
  groupSub: {
    fontSize: 12,
  },
  groupActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs + 2,
  },
  emptyAddons: {
    fontSize: 12,
    fontStyle: 'italic',
    paddingVertical: 4,
  },
  addonsList: {
    gap: Spacing.xs + 2,
  },
  addonRow: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  addonInfo: {
    flex: 1,
    gap: 2,
  },
  addonName: {
    fontSize: 14,
    fontWeight: '700',
  },
  addonPrice: {
    fontSize: 12,
    fontWeight: '600',
  },
  addonControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs + 2,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  twoCol: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  errorBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: Spacing.md,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
