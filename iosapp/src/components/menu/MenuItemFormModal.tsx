import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ApiClientError, type ScopedMenuApi } from '@/api';
import { Button } from '@/components/ui/Button';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { SheetModal } from '@/components/ui/SheetModal';
import { SwitchRow } from '@/components/ui/SwitchRow';
import { TextField } from '@/components/ui/TextField';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Category, MenuItem } from '@/types/api';

interface MenuItemFormModalProps {
  visible: boolean;
  editing: MenuItem | null;
  categories: Category[];
  menuApi: ScopedMenuApi;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function formatTimeInput(value: string | null | undefined): string {
  if (!value) return '';
  return value.slice(0, 5);
}

export function MenuItemFormModal({
  visible,
  editing,
  categories,
  menuApi,
  onClose,
  onSaved,
}: MenuItemFormModalProps) {
  const theme = useTheme();

  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [basePrice, setBasePrice] = useState('');
  const [prepTimeMin, setPrepTimeMin] = useState('10');
  const [imageUrl, setImageUrl] = useState('');
  const [availableFrom, setAvailableFrom] = useState('');
  const [availableTo, setAvailableTo] = useState('');
  const [isVeg, setIsVeg] = useState(true);
  const [isAvailable, setIsAvailable] = useState(true);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});

  useEffect(() => {
    if (!visible) return;
    setFormError(null);
    setFieldErrors({});

    if (editing) {
      setCategoryId(editing.category_id ? String(editing.category_id) : '');
      setName(editing.name ?? '');
      setDescription(editing.description ?? '');
      setBasePrice(editing.base_price != null ? String(editing.base_price) : '');
      setPrepTimeMin(
        editing.prep_time_min != null ? String(editing.prep_time_min) : '',
      );
      setImageUrl(editing.image_url ?? '');
      setAvailableFrom(formatTimeInput(editing.available_from));
      setAvailableTo(formatTimeInput(editing.available_to));
      setIsVeg(Boolean(editing.is_veg));
      setIsAvailable(Boolean(editing.is_available));
    } else {
      setCategoryId(
        categories[0]?.category_id ? String(categories[0].category_id) : '',
      );
      setName('');
      setDescription('');
      setBasePrice('');
      setPrepTimeMin('10');
      setImageUrl('');
      setAvailableFrom('');
      setAvailableTo('');
      setIsVeg(true);
      setIsAvailable(true);
    }
  }, [categories, editing, visible]);

  const handleSave = async () => {
    setFormError(null);
    const nextErrors: Record<string, string> = {};
    const numPrice = Number(basePrice);

    if (!categoryId) nextErrors.category_id = 'Select a category';
    if (!name.trim()) nextErrors.name = 'Item name is required';
    if (basePrice.trim() === '' || Number.isNaN(numPrice) || numPrice < 0) {
      nextErrors.base_price = 'Valid base price is required';
    }
    if (prepTimeMin.trim() !== '') {
      const numPrep = Number(prepTimeMin);
      if (!Number.isInteger(numPrep) || numPrep < 0) {
        nextErrors.prep_time_min = 'Prep time must be 0 or greater';
      }
    }
    if (availableFrom.trim() && !TIME_PATTERN.test(availableFrom.trim())) {
      nextErrors.available_from = 'Use HH:MM (24-hour, e.g. 08:30)';
    }
    if (availableTo.trim() && !TIME_PATTERN.test(availableTo.trim())) {
      nextErrors.available_to = 'Use HH:MM (24-hour, e.g. 22:00)';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSaving(true);

    try {
      const payload = {
        category_id: Number(categoryId),
        name: name.trim(),
        description: description.trim() || null,
        base_price: numPrice,
        image_url: imageUrl.trim() || null,
        is_veg: isVeg,
        is_available: isAvailable,
        prep_time_min:
          prepTimeMin.trim() === '' ? null : Number(prepTimeMin.trim()),
        available_from: availableFrom.trim() || null,
        available_to: availableTo.trim() || null,
      };

      if (editing) {
        await menuApi.updateMenuItem(editing.item_id, payload);
      } else {
        await menuApi.createMenuItem(payload);
      }
      onClose();
      await onSaved();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
        setFieldErrors(err.fieldErrors);
      } else {
        setFormError('Failed to save menu item.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={editing ? `Edit ${editing.name}` : 'Add Menu Item'}
      footer={
        <>
          <Button
            title="Cancel"
            variant="outline"
            onPress={onClose}
            style={styles.flex}
          />
          <Button
            title={editing ? 'Save Changes' : 'Create Item'}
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

      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: theme.text }]}>Category</Text>
        <ChipSelector
          value={categoryId}
          onChange={(val) => {
            setCategoryId(val);
            if (fieldErrors.category_id) {
              setFieldErrors((prev) => ({ ...prev, category_id: undefined }));
            }
          }}
          options={categories.map((c) => ({
            value: String(c.category_id),
            label: c.name,
          }))}
        />
        {fieldErrors.category_id ? (
          <Text style={[styles.errLine, { color: theme.danger }]}>
            {fieldErrors.category_id}
          </Text>
        ) : null}
      </View>

      <TextField
        label="Item Name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Caramel Latte"
        error={fieldErrors.name}
      />

      <TextField
        label="Description (optional)"
        value={description}
        onChangeText={setDescription}
        placeholder="Short dish description…"
        multiline
        numberOfLines={2}
        error={fieldErrors.description}
      />

      <View style={styles.twoCol}>
        <View style={styles.flex}>
          <TextField
            label="Base Price"
            value={basePrice}
            onChangeText={setBasePrice}
            keyboardType="decimal-pad"
            placeholder="0.00"
            error={fieldErrors.base_price}
          />
        </View>
        <View style={styles.flex}>
          <TextField
            label="Prep Time (min)"
            value={prepTimeMin}
            onChangeText={(t) => setPrepTimeMin(t.replace(/\D/g, ''))}
            keyboardType="number-pad"
            placeholder="10"
            error={fieldErrors.prep_time_min}
          />
        </View>
      </View>

      <TextField
        label="Image URL (optional)"
        value={imageUrl}
        onChangeText={setImageUrl}
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="https://..."
        error={fieldErrors.image_url}
      />

      <View style={styles.twoCol}>
        <View style={styles.flex}>
          <TextField
            label="Available From"
            value={availableFrom}
            onChangeText={setAvailableFrom}
            placeholder="HH:MM (08:00)"
            autoCapitalize="none"
            error={fieldErrors.available_from}
          />
        </View>
        <View style={styles.flex}>
          <TextField
            label="Available To"
            value={availableTo}
            onChangeText={setAvailableTo}
            placeholder="HH:MM (22:00)"
            autoCapitalize="none"
            error={fieldErrors.available_to}
          />
        </View>
      </View>

      <SwitchRow
        label="Vegetarian Item"
        value={isVeg}
        onValueChange={setIsVeg}
      />

      <SwitchRow
        label="Currently Available (In Stock)"
        value={isAvailable}
        onValueChange={setIsAvailable}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  errLine: {
    fontSize: 12,
    fontWeight: '500',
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
