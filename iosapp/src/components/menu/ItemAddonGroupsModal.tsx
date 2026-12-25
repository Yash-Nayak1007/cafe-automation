import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, type ScopedMenuApi } from '@/api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SheetModal } from '@/components/ui/SheetModal';
import { EmptyState } from '@/components/ui/StateViews';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { AddonGroup, MenuItem } from '@/types/api';

interface ItemAddonGroupsModalProps {
  item: MenuItem | null;
  addonGroups: AddonGroup[];
  menuApi: ScopedMenuApi;
  onClose: () => void;
  onChanged: () => Promise<void>;
}

export function ItemAddonGroupsModal({
  item,
  addonGroups,
  menuApi,
  onClose,
  onChanged,
}: ItemAddonGroupsModalProps) {
  const theme = useTheme();
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setSelectedIds((item.addon_groups ?? []).map((g) => g.group_id));
  }, [item]);

  if (!item) return null;

  const toggleGroup = (groupId: number) => {
    setSelectedIds((prev) =>
      prev.includes(groupId)
        ? prev.filter((id) => id !== groupId)
        : [...prev, groupId],
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await menuApi.attachAddonGroupsToItem(item.item_id, selectedIds);
      onClose();
      await onChanged();
    } catch (err) {
      Alert.alert(
        'Save Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to attach add-on groups',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      visible={Boolean(item)}
      onClose={onClose}
      title={`Add-on Groups — ${item.name}`}
      subtitle="Select which customization groups customers can pick on this item."
      footer={
        <>
          <Button
            title="Cancel"
            variant="outline"
            onPress={onClose}
            style={styles.flex}
          />
          <Button
            title={`Save (${selectedIds.length})`}
            onPress={() => void handleSave()}
            loading={saving}
            style={styles.flex}
          />
        </>
      }>
      {addonGroups.length === 0 ? (
        <EmptyState
          icon="options-outline"
          title="No add-on groups yet"
          description="Create add-on groups in the Add-ons tab first."
        />
      ) : (
        <View style={styles.list}>
          {addonGroups.map((grp) => {
            const checked = selectedIds.includes(grp.group_id);
            return (
              <Pressable
                key={grp.group_id}
                onPress={() => toggleGroup(grp.group_id)}
                style={[
                  styles.row,
                  {
                    backgroundColor: checked ? theme.primarySoft : theme.surface,
                    borderColor: checked ? theme.primary : theme.border,
                  },
                ]}>
                <Ionicons
                  name={checked ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={checked ? theme.primary : theme.textMuted}
                />
                <View style={styles.info}>
                  <Text style={[styles.name, { color: theme.text }]}>
                    {grp.name}
                  </Text>
                  <Text style={[styles.meta, { color: theme.textSecondary }]}>
                    Min {grp.min_select} • Max {grp.max_select} •{' '}
                    {grp.addons?.length ?? 0} option(s)
                  </Text>
                </View>
                <Badge
                  label={checked ? 'Attached' : 'Off'}
                  tone={checked ? 'accent' : 'neutral'}
                />
              </Pressable>
            );
          })}
        </View>
      )}
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  list: {
    gap: Spacing.sm,
  },
  row: {
    borderRadius: Radius.md,
    borderWidth: 1.5,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 15,
    fontWeight: '800',
  },
  meta: {
    fontSize: 12,
  },
});
