import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton, Button, Empty, Icon, OfflineStrip, Pending, SignHeader, Type, type IconName } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { formatRange, tripStatus } from '@/lib/dates';
import { useTrip } from '@/lib/queries';
import { color } from '@/theme';
import { ExpensesTab } from '@/trip/ExpensesTab';
import { PlacesTab } from '@/trip/PlacesTab';
import { PlanTab } from '@/trip/PlanTab';
import { TicketsTab } from '@/trip/TicketsTab';

const TABS = {
  plan: { label: 'Plan', icon: 'calendar-text', Body: PlanTab },
  tickets: { label: 'Tickets', icon: 'ticket-confirmation', Body: TicketsTab },
  places: { label: 'Places', icon: 'map-marker', Body: PlacesTab },
  expenses: { label: 'Expenses', icon: 'cash', Body: ExpensesTab },
} satisfies Record<string, { label: string; icon: IconName; Body: unknown }>;
type Tab = keyof typeof TABS;

export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: trip, error, refetch, isRefetchError } = useTrip(id);
  const { bottom } = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('plan');

  const gone = error instanceof ApiError && error.status === 404;
  if (gone || !trip) {
    return (
      <View style={styles.screen}>
        <SignHeader left={<BackButton />} />
        {gone ? (
          <Empty icon="map-marker-off" title="This trip is not available" hint="It was deleted, or you are no longer on it.">
            <Button label="Back to your trips" onPress={() => router.dismissTo('/')} />
          </Empty>
        ) : (
          <Pending error={error?.message ?? null} onRetry={() => void refetch()} />
        )}
      </View>
    );
  }

  const { Body } = TABS[tab];
  return (
    <View style={styles.screen}>
      <SignHeader
        left={<BackButton />}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`People on this trip: ${trip.members.length}`}
            onPress={() => router.push({ pathname: '/trip/[id]/people', params: { id } })}
            style={styles.people}>
            <Icon name="account-multiple-plus" size={20} tint={color.sign} />
            <Type as="strong" tint={color.sign}>
              {trip.role === 'owner' ? 'Share' : 'People'}
            </Type>
          </Pressable>
        }>
        <Type as="hero" numberOfLines={2}>
          {trip.name}
        </Type>
        <Type as="strong">
          {trip.destination}, {formatRange(trip.startDate, trip.endDate)}
        </Type>
        <Type>{tripStatus(trip.startDate, trip.endDate).label}</Type>
      </SignHeader>

      <View style={styles.tabs} accessibilityRole="tablist">
        {(Object.keys(TABS) as Tab[]).map((key) => {
          const on = key === tab;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              aria-selected={on}
              onPress={() => setTab(key)}
              style={[styles.tab, on && styles.tabOn]}>
              <Icon name={TABS[key].icon} size={22} tint={on ? color.ink : '#FFFFFF'} />
              <Type as="small" tint={on ? color.ink : '#FFFFFF'} numberOfLines={1}>
                {TABS[key].label}
              </Type>
            </Pressable>
          );
        })}
      </View>
      {isRefetchError && <OfflineStrip />}

      <ScrollView
        key={tab}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void refetch()} />}
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 32 }]}>
        <Body trip={trip} canEdit={trip.role !== 'viewer'} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.floor },
  people: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    height: 40,
    paddingHorizontal: 14,
    marginRight: 10,
    borderRadius: 6,
    backgroundColor: color.ink,
  },
  tabs: { flexDirection: 'row', backgroundColor: color.ink, padding: 6, gap: 4 },
  tab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 6 },
  tabOn: { backgroundColor: color.sign },
  content: { padding: 16, gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
});
