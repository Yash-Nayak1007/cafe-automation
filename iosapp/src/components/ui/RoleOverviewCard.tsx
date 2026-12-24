import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { ColdStartBanner } from '@/components/ui/ColdStartBanner';
import { RoleHeader } from '@/components/ui/RoleHeader';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { API_BASE_URL } from '@/constants/config';
import { PORTAL_META, type AppPortal } from '@/constants/roles';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';

interface RoleOverviewCardProps {
  portal: AppPortal;
  upcomingFeatures: string[];
}

export function RoleOverviewCard({
  portal,
  upcomingFeatures,
}: RoleOverviewCardProps) {
  const theme = useTheme();
  const { user, cafe, serverWaking, refreshProfile } = useAuth();
  const [refreshing, setRefreshing] = React.useState(false);
  const meta = PORTAL_META[portal];

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshProfile();
    } catch {
      // 401 handled globally by AuthContext
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <ScreenContainer scroll refreshing={refreshing} onRefresh={handleRefresh}>
      <RoleHeader portal={portal} />
      <ColdStartBanner visible={serverWaking} />

      <Card>
        <View style={styles.titleRow}>
          <View style={[styles.iconBox, { backgroundColor: theme.primarySoft }]}>
            <Ionicons name="checkmark-circle" size={24} color={theme.primary} />
          </View>
          <View style={styles.titleCopy}>
            <Text style={[styles.heading, { color: theme.text }]}>{meta.title}</Text>
            <Text style={[styles.sub, { color: theme.textSecondary }]}>
              {meta.subtitle}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.metaBox,
            { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
          ]}>
          <MetaRow label="Signed in as" value={`${user?.name ?? '—'} (${user?.email ?? '—'})`} />
          <MetaRow label="Role" value={user?.role ?? '—'} />
          <MetaRow
            label="Outlet Type"
            value={
              cafe
                ? `${cafe.outlet_type === 'stall' || cafe.food_court_id ? 'Food Court Stall' : 'Cafe'} (#${cafe.cafe_id})`
                : '—'
            }
          />
          <MetaRow label="Currency / Tax" value={cafe ? `${cafe.currency} • ${cafe.tax_percent}%` : '—'} />
          <MetaRow label="Backend" value={API_BASE_URL || 'Not configured'} />
        </View>
      </Card>

      <Card>
        <View style={styles.nextHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Session Ready
          </Text>
          <Badge label="Phase 1 Verified" tone="success" dot />
        </View>
        <Text style={[styles.hint, { color: theme.textSecondary }]}>
          Your JWT is stored in Expo SecureStore and routed automatically by role. Pull down anytime to re-verify your session. Next screens for this role:
        </Text>
        <View style={styles.featureList}>
          {upcomingFeatures.map((feature) => (
            <View key={feature} style={styles.featureRow}>
              <Ionicons name="ellipse" size={7} color={theme.primary} />
              <Text style={[styles.featureText, { color: theme.text }]}>{feature}</Text>
            </View>
          ))}
        </View>
      </Card>
    </ScreenContainer>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={styles.metaRow}>
      <Text style={[styles.metaLabel, { color: theme.textMuted }]}>{label}</Text>
      <Text style={[styles.metaValue, { color: theme.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCopy: {
    flex: 1,
    gap: 2,
  },
  heading: {
    fontSize: 18,
    fontWeight: '800',
  },
  sub: {
    fontSize: 13,
    lineHeight: 18,
  },
  metaBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.md,
  },
  metaLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  metaValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '700',
  },
  nextHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  hint: {
    fontSize: 13,
    lineHeight: 19,
  },
  featureList: {
    gap: Spacing.sm,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  featureText: {
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
});
