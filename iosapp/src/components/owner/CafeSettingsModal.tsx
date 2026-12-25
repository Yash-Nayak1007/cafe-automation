import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ApiClientError, ownerApi } from '@/api';
import { Button } from '@/components/ui/Button';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { SheetModal } from '@/components/ui/SheetModal';
import { SwitchRow } from '@/components/ui/SwitchRow';
import { TextField } from '@/components/ui/TextField';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Cafe, OnlineIncentiveType } from '@/types/api';

const CURRENCY_OPTIONS = ['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD'] as const;

interface CafeSettingsModalProps {
  visible: boolean;
  cafe: Cafe | null;
  onClose: () => void;
  onUpdated: (cafe: Cafe) => Promise<void>;
}

export function CafeSettingsModal({
  visible,
  cafe,
  onClose,
  onUpdated,
}: CafeSettingsModalProps) {
  const theme = useTheme();

  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [taxPercent, setTaxPercent] = useState('5');
  const [isOpen, setIsOpen] = useState(true);
  const [prioritisePaid, setPrioritisePaid] = useState(true);
  const [incentiveType, setIncentiveType] =
    useState<OnlineIncentiveType>('none');
  const [incentiveValue, setIncentiveValue] = useState('0');
  const [incentiveCap, setIncentiveCap] = useState('');

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!visible || !cafe) return;
    setFormError(null);
    setFieldErrors({});
    setName(cafe.name ?? '');
    setOwnerName(cafe.owner_name ?? '');
    setPhone(cafe.phone ?? '');
    setEmail(cafe.email ?? '');
    setAddress(cafe.address ?? '');
    setCurrency(cafe.currency || 'INR');
    setTaxPercent(cafe.tax_percent != null ? String(cafe.tax_percent) : '0');
    setIsOpen(cafe.is_open !== false);
    setPrioritisePaid(cafe.prioritise_paid_orders !== false);
    setIncentiveType(cafe.online_incentive_type || 'none');
    setIncentiveValue(
      cafe.online_incentive_value != null
        ? String(cafe.online_incentive_value)
        : '0',
    );
    setIncentiveCap(
      cafe.online_incentive_cap != null
        ? String(cafe.online_incentive_cap)
        : '',
    );
  }, [cafe, visible]);

  const handleSave = async () => {
    setFormError(null);
    const nextErrors: Record<string, string> = {};
    const taxVal = Number(taxPercent);
    const incVal = Number(incentiveValue || 0);

    if (!name.trim()) nextErrors.name = 'Cafe name is required';
    if (!ownerName.trim()) nextErrors.owner_name = 'Owner name is required';
    if (Number.isNaN(taxVal) || taxVal < 0 || taxVal > 100) {
      nextErrors.tax_percent = 'Tax must be between 0 and 100';
    }
    if (incentiveType !== 'none' && (Number.isNaN(incVal) || incVal < 0)) {
      nextErrors.online_incentive_value = 'Incentive value must be >= 0';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const res = await ownerApi.updateCafe({
        name: name.trim(),
        owner_name: ownerName.trim(),
        phone: phone.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        currency,
        tax_percent: taxVal,
        is_open: isOpen,
        prioritise_paid_orders: prioritisePaid,
        online_incentive_type: incentiveType,
        online_incentive_value: incentiveType === 'none' ? 0 : incVal,
        online_incentive_cap:
          incentiveType !== 'none' && incentiveCap.trim() !== ''
            ? Number(incentiveCap)
            : null,
      });
      await onUpdated(res.cafe);
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
        setFieldErrors(err.fieldErrors);
      } else {
        setFormError('Failed to save cafe settings');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Cafe Settings"
      subtitle="Update outlet status, tax, currency & online payment preferences."
      footer={
        <>
          <Button
            title="Cancel"
            variant="outline"
            onPress={onClose}
            style={styles.flex}
          />
          <Button
            title="Save Settings"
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

      <SwitchRow
        label="Cafe Open for Customer Orders"
        description="Turn off to pause incoming QR customer orders."
        value={isOpen}
        onValueChange={setIsOpen}
      />

      <SwitchRow
        label="Prioritise Paid Orders in Queue"
        description="Places online-paid tickets ahead of unpaid counter orders."
        value={prioritisePaid}
        onValueChange={setPrioritisePaid}
      />

      <TextField
        label="Cafe Name"
        value={name}
        onChangeText={setName}
        error={fieldErrors.name}
      />

      <TextField
        label="Owner Name"
        value={ownerName}
        onChangeText={setOwnerName}
        error={fieldErrors.owner_name}
      />

      <View style={styles.twoCol}>
        <View style={styles.flex}>
          <TextField
            label="Phone"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            error={fieldErrors.phone}
          />
        </View>
        <View style={styles.flex}>
          <TextField
            label="Tax (%)"
            value={taxPercent}
            onChangeText={setTaxPercent}
            keyboardType="decimal-pad"
            error={fieldErrors.tax_percent}
          />
        </View>
      </View>

      <TextField
        label="Contact Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        error={fieldErrors.email}
      />

      <TextField
        label="Address"
        value={address}
        onChangeText={setAddress}
        multiline
        numberOfLines={2}
        error={fieldErrors.address}
      />

      <View style={styles.group}>
        <Text style={[styles.label, { color: theme.text }]}>Currency</Text>
        <ChipSelector
          value={currency}
          onChange={setCurrency}
          options={CURRENCY_OPTIONS.map((c) => ({ value: c, label: c }))}
        />
      </View>

      <View style={styles.group}>
        <Text style={[styles.label, { color: theme.text }]}>
          Online Payment Incentive
        </Text>
        <ChipSelector
          value={incentiveType}
          onChange={setIncentiveType}
          options={[
            { value: 'none', label: 'None' },
            { value: 'percent', label: 'Percent %' },
            { value: 'flat', label: 'Flat Off' },
          ]}
        />
      </View>

      {incentiveType !== 'none' ? (
        <View style={styles.twoCol}>
          <View style={styles.flex}>
            <TextField
              label={incentiveType === 'percent' ? 'Discount (%)' : `Flat (${currency})`}
              value={incentiveValue}
              onChangeText={setIncentiveValue}
              keyboardType="decimal-pad"
              error={fieldErrors.online_incentive_value}
            />
          </View>
          <View style={styles.flex}>
            <TextField
              label="Max Cap (optional)"
              value={incentiveCap}
              onChangeText={setIncentiveCap}
              keyboardType="decimal-pad"
              placeholder="No cap"
              error={fieldErrors.online_incentive_cap}
            />
          </View>
        </View>
      ) : null}
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  twoCol: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  group: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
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
