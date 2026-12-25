import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ApiClientError, type ScopedMenuApi } from '@/api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SheetModal } from '@/components/ui/SheetModal';
import { EmptyState } from '@/components/ui/StateViews';
import { SwitchRow } from '@/components/ui/SwitchRow';
import { TextField } from '@/components/ui/TextField';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Category } from '@/types/api';

interface CategoriesSectionProps {
  categories: Category[];
  menuApi: ScopedMenuApi;
  onChanged: () => Promise<void>;
}

export function CategoriesSection({
  categories,
  menuApi,
  onChanged,
}: CategoriesSectionProps) {
  const theme = useTheme();
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [displayOrder, setDisplayOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    display_order?: string;
  }>({});

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDisplayOrder(String(categories.length + 1));
    setIsActive(true);
    setFormError(null);
    setFieldErrors({});
    setModalVisible(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setDisplayOrder(String(cat.display_order ?? 0));
    setIsActive(Boolean(cat.is_active));
    setFormError(null);
    setFieldErrors({});
    setModalVisible(true);
  };

  const handleSave = async () => {
    setFormError(null);
    const trimmed = name.trim();
    const orderNum = Number(displayOrder || 0);
    const nextErrors: { name?: string; display_order?: string } = {};
    if (!trimmed) nextErrors.name = 'Category name is required';
    if (!Number.isInteger(orderNum) || orderNum < 0) {
      nextErrors.display_order = 'Display order must be 0 or greater';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const payload = {
        name: trimmed,
        display_order: orderNum,
        is_active: isActive,
      };
      if (editing) {
        await menuApi.updateCategory(editing.category_id, payload);
      } else {
        await menuApi.createCategory(payload);
      }
      setModalVisible(false);
      await onChanged();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
        setFieldErrors({
          name: err.fieldErrors.name,
          display_order: err.fieldErrors.display_order,
        });
      } else {
        setFormError('Failed to save category');
      }
    } finally {
      setSaving(false);
    }
  };

  const moveCategory = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= categories.length) return;
    const reordered = [...categories];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);

    setReordering(true);
    try {
      await menuApi.reorderCategories(
        reordered.map((cat, idx) => ({
          category_id: cat.category_id,
          display_order: idx + 1,
        })),
      );
      await onChanged();
    } catch (err) {
      Alert.alert(
        'Reorder Failed',
        err instanceof ApiClientError
          ? err.message
          : 'Could not reorder categories',
      );
    } finally {
      setReordering(false);
    }
  };

  const confirmDelete = (cat: Category) => {
    Alert.alert(
      `Delete "${cat.name}"?`,
      'Categories containing active menu items cannot be deleted until items are moved or removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void menuApi
              .deleteCategory(cat.category_id)
              .then(() => onChanged())
              .catch((err) => {
                Alert.alert(
                  'Cannot Delete Category',
                  err instanceof ApiClientError
                    ? err.message
                    : 'Unable to delete category',
                );
              });
          },
        },
      ],
    );
  };

  return (
    <View style={styles.section}>
      <View style={styles.topRow}>
        <View style={styles.topCopy}>
          <Text style={[styles.heading, { color: theme.text }]}>
            Categories ({categories.length})
          </Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>
            Reorder how sections appear on the customer menu.
          </Text>
        </View>
        <Button
          title="Add"
          size="sm"
          onPress={openCreate}
          leftIcon={<Ionicons name="add" size={16} color={theme.onPrimary} />}
        />
      </View>

      {categories.length === 0 ? (
        <EmptyState
          icon="layers-outline"
          title="No categories yet"
          description="Create your first category (e.g. Hot Beverages, Bakery) before adding menu items."
          actionLabel="Create Category"
          onAction={openCreate}
        />
      ) : (
        <View style={styles.list}>
          {categories.map((cat, idx) => (
            <Card key={cat.category_id} style={styles.catCard}>
              <View style={styles.catTop}>
                <View style={styles.catInfo}>
                  <View style={styles.catTitleRow}>
                    <Text style={[styles.catName, { color: theme.text }]}>
                      {cat.name}
                    </Text>
                    <Badge
                      label={cat.is_active ? 'Active' : 'Hidden'}
                      tone={cat.is_active ? 'success' : 'neutral'}
                    />
                  </View>
                  <Text style={[styles.catMeta, { color: theme.textMuted }]}>
                    Display Order #{cat.display_order}
                  </Text>
                </View>
              </View>

              <View style={styles.actionsRow}>
                <Button
                  title="Up"
                  size="sm"
                  variant="outline"
                  disabled={idx === 0 || reordering}
                  onPress={() => void moveCategory(idx, -1)}
                  leftIcon={
                    <Ionicons name="arrow-up" size={14} color={theme.text} />
                  }
                />
                <Button
                  title="Down"
                  size="sm"
                  variant="outline"
                  disabled={idx === categories.length - 1 || reordering}
                  onPress={() => void moveCategory(idx, 1)}
                  leftIcon={
                    <Ionicons name="arrow-down" size={14} color={theme.text} />
                  }
                />
                <Button
                  title="Edit"
                  size="sm"
                  variant="secondary"
                  onPress={() => openEdit(cat)}
                  leftIcon={
                    <Ionicons name="create-outline" size={14} color={theme.text} />
                  }
                />
                <Button
                  title="Delete"
                  size="sm"
                  variant="ghost"
                  onPress={() => confirmDelete(cat)}
                  leftIcon={
                    <Ionicons name="trash-outline" size={14} color={theme.danger} />
                  }
                />
              </View>
            </Card>
          ))}
        </View>
      )}

      <SheetModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        title={editing ? 'Edit Category' : 'New Category'}
        footer={
          <>
            <Button
              title="Cancel"
              variant="outline"
              onPress={() => setModalVisible(false)}
              style={styles.flex}
            />
            <Button
              title={editing ? 'Save Changes' : 'Create'}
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

        <TextField
          label="Category Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Espresso Bar"
          error={fieldErrors.name}
        />

        <TextField
          label="Display Order"
          value={displayOrder}
          onChangeText={(t) => setDisplayOrder(t.replace(/\D/g, ''))}
          keyboardType="number-pad"
          error={fieldErrors.display_order}
        />

        <SwitchRow
          label="Visible on Customer Menu"
          description="Turn off to temporarily hide all dishes in this section."
          value={isActive}
          onValueChange={setIsActive}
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
    gap: Spacing.sm + 2,
  },
  catCard: {
    padding: Spacing.md,
    gap: Spacing.sm + 2,
  },
  catTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  catInfo: {
    flex: 1,
    gap: 4,
  },
  catTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  catName: {
    fontSize: 16,
    fontWeight: '800',
  },
  catMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs + 2,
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
