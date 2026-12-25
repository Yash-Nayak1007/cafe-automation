import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';

import { ApiClientError, customerApi, foodCourtApi } from '@/api';
import {
  Badge,
  Button,
  Card,
  CartFloatingBar,
  ChipSelector,
  ColdStartBanner,
  EmptyState,
  ErrorState,
  HeaderBar,
  LoadingState,
  ScreenContainer,
  TextField,
} from '@/components';
import { Radius, Spacing } from '@/constants/theme';
import { useCart } from '@/hooks/useCart';
import { useDebounce } from '@/hooks/useDebounce';
import { useServerWaking } from '@/hooks/useServerWaking';
import { useTheme } from '@/hooks/useTheme';
import type { PublicCafe, PublicFoodCourt } from '@/types/api';

type DirectoryFilter = 'all' | 'cafes' | 'foodcourts';

export default function ExploreDirectoryScreen() {
  const theme = useTheme();
  const router = useRouter();
  const serverWaking = useServerWaking();
  const { scope } = useCart();

  const [filter, setFilter] = useState<DirectoryFilter>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const [cafes, setCafes] = useState<PublicCafe[]>([]);
  const [foodCourts, setFoodCourts] = useState<PublicFoodCourt[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDirectory = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const cleanSearch = debouncedSearch.trim() || undefined;
        const [cafeRes, fcRes] = await Promise.all([
          customerApi.listCafes({ search: cleanSearch, limit: 50 }),
          foodCourtApi
            .listFoodCourts({ search: cleanSearch, limit: 30 })
            .catch(() => ({ food_courts: [], total: 0, limit: 30, offset: 0 })),
        ]);
        setCafes(cafeRes.cafes ?? []);
        setFoodCourts(fcRes.food_courts ?? []);
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load cafes right now.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [debouncedSearch],
  );

  useEffect(() => {
    void loadDirectory(false);
  }, [loadDirectory]);

  const handleCheckoutFromBar = () => {
    if (!scope) return;
    if (scope.type === 'foodcourt') {
      router.push({
        pathname: '/foodcourt/[foodCourtId]/checkout',
        params: { foodCourtId: String(scope.id) },
      });
    } else {
      router.push({
        pathname: '/cafe/[cafeId]/checkout',
        params: { cafeId: String(scope.id) },
      });
    }
  };

  const showCafes = filter === 'all' || filter === 'cafes';
  const showFoodCourts = filter === 'all' || filter === 'foodcourts';
  const visibleCafes = showCafes ? cafes : [];
  const visibleFoodCourts = showFoodCourts ? foodCourts : [];
  const isEmpty = visibleCafes.length === 0 && visibleFoodCourts.length === 0;

  return (
    <ScreenContainer
      edges={['top', 'left', 'right']}
      contentContainerStyle={{ paddingHorizontal: 0, paddingVertical: 0 }}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadDirectory(true)}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }>
        <HeaderBar
          title="BiteByte Customer"
          subtitle="Scan table QR or browse live menus"
          rightSlot={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Scan QR code"
              hitSlop={8}
              onPress={() => router.push('/(tabs)/scan')}
              style={[
                styles.qrShortcut,
                {
                  backgroundColor: theme.primarySoft,
                  borderColor: theme.border,
                },
              ]}>
              <Ionicons name="qr-code-outline" size={18} color={theme.primary} />
            </Pressable>
          }
        />

        <ColdStartBanner visible={serverWaking} />

        <TextField
          value={search}
          onChangeText={setSearch}
          placeholder="Search cafes, food courts, or areas…"
          returnKeyType="search"
          clearButtonMode="while-editing"
          leftIcon={<Ionicons name="search" size={18} color={theme.textMuted} />}
        />

        <ChipSelector
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All (${cafes.length + foodCourts.length})` },
            { value: 'cafes', label: `Cafes (${cafes.length})` },
            { value: 'foodcourts', label: `Food Courts (${foodCourts.length})` },
          ]}
        />

        {loading && cafes.length === 0 && foodCourts.length === 0 ? (
          <View style={styles.statePad}>
            <LoadingState
              message="Finding open cafes & food courts…"
              serverWaking={serverWaking}
            />
          </View>
        ) : error && cafes.length === 0 && foodCourts.length === 0 ? (
          <ErrorState
            title="Could Not Load Directory"
            message={error}
            onRetry={() => void loadDirectory(false)}
          />
        ) : isEmpty ? (
          <EmptyState
            icon="storefront-outline"
            title="No matching cafes found"
            description="Try clearing your search filter or scan a cafe QR code directly."
            actionLabel="Scan QR Code"
            onAction={() => router.push('/(tabs)/scan')}
          />
        ) : (
          <View style={styles.sections}>
            {visibleFoodCourts.length > 0 ? (
              <View style={styles.group}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Food Courts
                </Text>
                {visibleFoodCourts.map((fc) => {
                  const openStalls = (fc.stalls ?? []).filter(
                    (s) => s.is_open,
                  ).length;
                  return (
                    <Card key={fc.food_court_id}>
                      <View style={styles.cardRow}>
                        {fc.logo_url ? (
                          <Image
                            source={{ uri: fc.logo_url }}
                            style={[
                              styles.logo,
                              { backgroundColor: theme.surfaceElevated },
                            ]}
                            contentFit="cover"
                          />
                        ) : (
                          <View
                            style={[
                              styles.logoFallback,
                              { backgroundColor: theme.primarySoft },
                            ]}>
                            <Ionicons
                              name="restaurant-outline"
                              size={22}
                              color={theme.primary}
                            />
                          </View>
                        )}
                        <View style={styles.cardBody}>
                          <Text style={[styles.cardTitle, { color: theme.text }]}>
                            {fc.name}
                          </Text>
                          {fc.address ? (
                            <Text
                              style={[
                                styles.cardSub,
                                { color: theme.textSecondary },
                              ]}
                              numberOfLines={1}>
                              {fc.address}
                            </Text>
                          ) : null}
                          <View style={styles.badges}>
                            <Badge
                              label={`${fc.stalls?.length ?? 0} stalls`}
                              tone="accent"
                            />
                            <Badge
                              label={`${openStalls} open`}
                              tone={openStalls > 0 ? 'success' : 'neutral'}
                              dot
                            />
                          </View>
                        </View>
                      </View>

                      <View style={styles.cardActions}>
                        <View style={styles.flex}>
                          <Button
                            title="Browse Stalls"
                            size="sm"
                            onPress={() =>
                              router.push({
                                pathname: '/foodcourt/[foodCourtId]',
                                params: { foodCourtId: String(fc.food_court_id) },
                              })
                            }
                            fullWidth
                          />
                        </View>
                        <Button
                          title="Ready Board"
                          size="sm"
                          variant="outline"
                          onPress={() =>
                            router.push({
                              pathname: '/foodcourt/[foodCourtId]/display',
                              params: { foodCourtId: String(fc.food_court_id) },
                            })
                          }
                        />
                      </View>
                    </Card>
                  );
                })}
              </View>
            ) : null}

            {visibleCafes.length > 0 ? (
              <View style={styles.group}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Cafes
                </Text>
                {visibleCafes.map((cafe) => (
                  <Card key={cafe.cafe_id}>
                    <View style={styles.cardRow}>
                      {cafe.logo_url ? (
                        <Image
                          source={{ uri: cafe.logo_url }}
                          style={[
                            styles.logo,
                            { backgroundColor: theme.surfaceElevated },
                          ]}
                          contentFit="cover"
                        />
                      ) : (
                        <View
                          style={[
                            styles.logoFallback,
                            { backgroundColor: theme.primarySoft },
                          ]}>
                          <Ionicons
                            name="cafe-outline"
                            size={22}
                            color={theme.primary}
                          />
                        </View>
                      )}

                      <View style={styles.cardBody}>
                        <View style={styles.titleRow}>
                          <Text
                            style={[styles.cardTitle, { color: theme.text }]}
                            numberOfLines={1}>
                            {cafe.name}
                          </Text>
                          <Badge
                            label={cafe.is_open ? 'Open' : 'Closed'}
                            tone={cafe.is_open ? 'success' : 'danger'}
                            dot
                          />
                        </View>
                        {cafe.cuisine ? (
                          <Text
                            style={[
                              styles.cardSub,
                              { color: theme.textSecondary },
                            ]}
                            numberOfLines={1}>
                            {cafe.cuisine}
                          </Text>
                        ) : null}
                        {cafe.address ? (
                          <Text
                            style={[styles.cardAddr, { color: theme.textMuted }]}
                            numberOfLines={1}>
                            {cafe.address}
                          </Text>
                        ) : null}
                        {cafe.online_incentive_type !== 'none' &&
                        cafe.online_incentive_value > 0 ? (
                          <Badge
                            label={
                              cafe.online_incentive_type === 'percent'
                                ? `Save ${cafe.online_incentive_value}% on online pay`
                                : `Save ${cafe.currency} ${cafe.online_incentive_value} online`
                            }
                            tone="info"
                          />
                        ) : null}
                      </View>
                    </View>

                    <Button
                      title="View Menu"
                      size="sm"
                      variant={cafe.is_open ? 'primary' : 'secondary'}
                      onPress={() =>
                        router.push({
                          pathname: '/cafe/[cafeId]',
                          params: { cafeId: String(cafe.cafe_id) },
                        })
                      }
                      rightIcon={
                        <Ionicons
                          name="arrow-forward"
                          size={15}
                          color={cafe.is_open ? '#FFFFFF' : theme.text}
                        />
                      }
                      fullWidth
                    />
                  </Card>
                ))}
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      <CartFloatingBar onPress={handleCheckoutFromBar} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  qrShortcut: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statePad: {
    minHeight: 240,
  },
  sections: {
    gap: Spacing.lg,
  },
  group: {
    gap: Spacing.md,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  logo: {
    width: 54,
    height: 54,
    borderRadius: Radius.md,
  },
  logoFallback: {
    width: 54,
    height: 54,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  cardTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
  },
  cardSub: {
    fontSize: 13,
    fontWeight: '600',
  },
  cardAddr: {
    fontSize: 12,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  flex: {
    flex: 1,
  },
});
