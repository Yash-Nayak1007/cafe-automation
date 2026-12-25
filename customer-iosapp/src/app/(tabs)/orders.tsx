import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { ApiClientError, customerApi, foodCourtApi } from '@/api';
import {
  Badge,
  Button,
  Card,
  ChipSelector,
  EmptyState,
  HeaderBar,
  ScreenContainer,
  TextField,
} from '@/components';
import {
  formatCurrency,
  formatDateTime,
  ORDER_STATUS_META,
} from '@/constants/orders';
import { Radius, Spacing } from '@/constants/theme';
import { useCart } from '@/hooks/useCart';
import { useTheme } from '@/hooks/useTheme';
import type {
  FoodCourtOrder,
  Order,
  PublicCafe,
  PublicFoodCourt,
} from '@/types/api';

type LookupScopeType = 'cafe' | 'foodcourt';

export default function OrdersAndLookupScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { recentOrders, removeRecentOrder, guestInfo } = useCart();

  const [lookupType, setLookupType] = useState<LookupScopeType>('cafe');
  const [cafes, setCafes] = useState<PublicCafe[]>([]);
  const [foodCourts, setFoodCourts] = useState<PublicFoodCourt[]>([]);
  const [selectedCafeId, setSelectedCafeId] = useState<string>('');
  const [selectedFcId, setSelectedFcId] = useState<string>('');
  const [phoneQuery, setPhoneQuery] = useState(guestInfo.customerPhone);
  const [tableQuery, setTableQuery] = useState('');

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [cafeResults, setCafeResults] = useState<Order[]>([]);
  const [fcResults, setFcResults] = useState<FoodCourtOrder[]>([]);

  useEffect(() => {
    let active = true;
    const loadOutlets = async () => {
      try {
        const [cafeRes, fcRes] = await Promise.all([
          customerApi.listCafes({ outlet_type: 'all', limit: 100 }),
          foodCourtApi
            .listFoodCourts({ limit: 50 })
            .catch(() => ({ food_courts: [] })),
        ]);
        if (!active) return;
        const cafeList = cafeRes.cafes ?? [];
        const fcList = fcRes.food_courts ?? [];
        setCafes(cafeList);
        setFoodCourts(fcList);
        if (cafeList.length > 0 && !selectedCafeId) {
          setSelectedCafeId(String(cafeList[0].cafe_id));
        }
        if (fcList.length > 0 && !selectedFcId) {
          setSelectedFcId(String(fcList[0].food_court_id));
        }
      } catch {
        // Users can still enter an outlet ID manually if directory fetch fails
      }
    };
    void loadOutlets();
    return () => {
      active = false;
    };
  }, [selectedCafeId, selectedFcId]);

  const handleLookup = async () => {
    const cleanPhone = phoneQuery.trim();
    const cleanTable = tableQuery.trim();
    if (!cleanPhone && !cleanTable) {
      setSearchError('Enter your phone number or table number to search.');
      return;
    }

    const rawOutletId =
      lookupType === 'cafe' ? selectedCafeId.trim() : selectedFcId.trim();
    const outletId = Number(rawOutletId);
    if (!Number.isInteger(outletId) || outletId <= 0) {
      setSearchError('Select or enter a valid Cafe or Food Court ID.');
      return;
    }

    setSearching(true);
    setSearchError(null);
    setHasSearched(true);

    try {
      if (lookupType === 'cafe') {
        const res = await customerApi.lookupOrders(outletId, {
          customer_phone: cleanPhone || undefined,
          table_no: cleanTable || undefined,
          limit: 20,
        });
        setCafeResults(res.orders ?? []);
        setFcResults([]);
      } else {
        const res = await foodCourtApi.lookupOrders(outletId, {
          customer_phone: cleanPhone || undefined,
          table_no: cleanTable || undefined,
          limit: 20,
        });
        setFcResults(res.orders ?? []);
        setCafeResults([]);
      }
    } catch (err) {
      setSearchError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to search orders right now.',
      );
      setCafeResults([]);
      setFcResults([]);
    } finally {
      setSearching(false);
    }
  };

  const openCafeOrder = (cafeId: number, orderId: number) => {
    router.push({
      pathname: '/cafe/[cafeId]/order/[orderId]',
      params: { cafeId: String(cafeId), orderId: String(orderId) },
    });
  };

  const openFcOrder = (foodCourtId: number, fcOrderId: number) => {
    router.push({
      pathname: '/foodcourt/[foodCourtId]/order/[fcOrderId]',
      params: {
        foodCourtId: String(foodCourtId),
        fcOrderId: String(fcOrderId),
      },
    });
  };

  return (
    <ScreenContainer scroll edges={['top', 'left', 'right']}>
      <HeaderBar
        title="Your Orders"
        subtitle="Track active pickups or find past orders"
      />

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Recent on This iPhone
        </Text>

        {recentOrders.length === 0 ? (
          <EmptyState
            icon="receipt-outline"
            title="No saved orders yet"
            description="Orders placed from this iPhone are saved here for one-tap live tracking and receipts."
            actionLabel="Browse Cafes"
            onAction={() => router.push('/(tabs)')}
          />
        ) : (
          recentOrders.map((entry) => {
            const meta = ORDER_STATUS_META[entry.status] ?? ORDER_STATUS_META.pending;
            return (
              <Card key={entry.key}>
                <View style={styles.recentHeader}>
                  <View style={styles.flex}>
                    <Text style={[styles.outletName, { color: theme.text }]}>
                      {entry.outletName}
                    </Text>
                    <Text style={[styles.metaLine, { color: theme.textSecondary }]}>
                      {entry.kind === 'foodcourt'
                        ? `Order #FC-${entry.orderId}`
                        : `Order #${entry.orderId}`}
                      {entry.tokenLabel ? ` • Token ${entry.tokenLabel}` : ''}
                    </Text>
                    <Text style={[styles.timeLine, { color: theme.textMuted }]}>
                      {formatDateTime(entry.createdAt)} •{' '}
                      {formatCurrency(entry.total, entry.currency)}
                    </Text>
                  </View>

                  <View style={styles.rightCol}>
                    <Badge label={meta.label} tone={meta.tone} dot />
                    <Pressable
                      hitSlop={8}
                      onPress={() => removeRecentOrder(entry.key)}
                      accessibilityLabel="Remove saved order">
                      <Ionicons
                        name="trash-outline"
                        size={16}
                        color={theme.textMuted}
                      />
                    </Pressable>
                  </View>
                </View>

                <Button
                  title="Track Order"
                  size="sm"
                  onPress={() =>
                    entry.kind === 'foodcourt'
                      ? openFcOrder(entry.outletId, entry.orderId)
                      : openCafeOrder(entry.outletId, entry.orderId)
                  }
                  rightIcon={
                    <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
                  }
                  fullWidth
                />
              </Card>
            );
          })
        )}
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Find Order by Phone or Table
        </Text>
        <Card>
          <ChipSelector
            value={lookupType}
            onChange={(next) => {
              setLookupType(next);
              setSearchError(null);
              setHasSearched(false);
            }}
            options={[
              { value: 'cafe', label: 'Cafe / Stall' },
              { value: 'foodcourt', label: 'Food Court' },
            ]}
          />

          {lookupType === 'cafe' && cafes.length > 0 ? (
            <ChipSelector
              value={selectedCafeId}
              onChange={setSelectedCafeId}
              options={cafes.slice(0, 15).map((c) => ({
                value: String(c.cafe_id),
                label: c.name,
              }))}
            />
          ) : null}

          {lookupType === 'foodcourt' && foodCourts.length > 0 ? (
            <ChipSelector
              value={selectedFcId}
              onChange={setSelectedFcId}
              options={foodCourts.slice(0, 15).map((fc) => ({
                value: String(fc.food_court_id),
                label: fc.name,
              }))}
            />
          ) : null}

          <TextField
            label={lookupType === 'cafe' ? 'Cafe / Stall ID' : 'Food Court ID'}
            value={lookupType === 'cafe' ? selectedCafeId : selectedFcId}
            onChangeText={
              lookupType === 'cafe' ? setSelectedCafeId : setSelectedFcId
            }
            keyboardType="number-pad"
            placeholder="e.g. 1"
          />

          <TextField
            label="Phone Number"
            value={phoneQuery}
            onChangeText={setPhoneQuery}
            keyboardType="phone-pad"
            placeholder="Phone used during checkout"
          />

          <TextField
            label="Or Table Number"
            value={tableQuery}
            onChangeText={setTableQuery}
            placeholder="e.g. T4"
          />

          {searchError ? (
            <Text style={[styles.errText, { color: theme.danger }]}>
              {searchError}
            </Text>
          ) : null}

          <Button
            title="Search Orders"
            onPress={() => void handleLookup()}
            loading={searching}
            leftIcon={<Ionicons name="search" size={16} color="#FFFFFF" />}
            fullWidth
          />
        </Card>

        {hasSearched && !searching && !searchError ? (
          lookupType === 'cafe' ? (
            cafeResults.length === 0 ? (
              <EmptyState
                icon="search-outline"
                title="No matching orders"
                description="Verify the cafe, phone number, or table number and try again."
              />
            ) : (
              cafeResults.map((ord) => {
                const meta = ORDER_STATUS_META[ord.status] ?? ORDER_STATUS_META.pending;
                return (
                  <Card key={ord.order_id} elevated>
                    <View style={styles.recentHeader}>
                      <View style={styles.flex}>
                        <Text style={[styles.outletName, { color: theme.text }]}>
                          Order #{ord.order_id}
                          {ord.token_label ? ` • Token ${ord.token_label}` : ''}
                        </Text>
                        <Text style={[styles.metaLine, { color: theme.textSecondary }]}>
                          {ord.customer_name || 'Guest'}
                          {ord.table_no ? ` • Table ${ord.table_no}` : ''}
                        </Text>
                        <Text style={[styles.timeLine, { color: theme.textMuted }]}>
                          {formatDateTime(ord.created_at)} •{' '}
                          {formatCurrency(ord.total)}
                        </Text>
                      </View>
                      <Badge label={meta.label} tone={meta.tone} />
                    </View>
                    <Button
                      title="Open Live Tracker"
                      size="sm"
                      variant="outline"
                      onPress={() => openCafeOrder(ord.cafe_id, ord.order_id)}
                      fullWidth
                    />
                  </Card>
                );
              })
            )
          ) : fcResults.length === 0 ? (
            <EmptyState
              icon="search-outline"
              title="No matching food court orders"
              description="Verify the food court, phone number, or table number and try again."
            />
          ) : (
            fcResults.map((fcOrd) => {
              const meta =
                ORDER_STATUS_META[fcOrd.status] ?? ORDER_STATUS_META.pending;
              return (
                <Card key={fcOrd.fc_order_id} elevated>
                  <View style={styles.recentHeader}>
                    <View style={styles.flex}>
                      <Text style={[styles.outletName, { color: theme.text }]}>
                        Food Court Order #FC-{fcOrd.fc_order_id}
                      </Text>
                      <Text style={[styles.metaLine, { color: theme.textSecondary }]}>
                        {fcOrd.food_court_name || `Food Court #${fcOrd.food_court_id}`}
                        {fcOrd.table_no ? ` • Table ${fcOrd.table_no}` : ''}
                      </Text>
                      <Text style={[styles.timeLine, { color: theme.textMuted }]}>
                        {formatDateTime(fcOrd.created_at)} •{' '}
                        {formatCurrency(fcOrd.total)}
                      </Text>
                    </View>
                    <Badge label={meta.label} tone={meta.tone} />
                  </View>
                  <Button
                    title="Open Live Tracker"
                    size="sm"
                    variant="outline"
                    onPress={() =>
                      openFcOrder(fcOrd.food_court_id, fcOrd.fc_order_id)
                    }
                    fullWidth
                  />
                </Card>
              );
            })
          )
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.md,
    paddingBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  recentHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  flex: {
    flex: 1,
    gap: 3,
  },
  outletName: {
    fontSize: 15,
    fontWeight: '800',
  },
  metaLine: {
    fontSize: 13,
    fontWeight: '600',
  },
  timeLine: {
    fontSize: 12,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: Spacing.sm,
  },
  errText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
