import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AvatarStack } from '@/components/Avatar';
import { BackButton, Button, Empty, HotButton, Icon, OfflineStrip, Pending, SignHeader, Type, type IconName } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { formatRange, tripStatus } from '@/lib/dates';
import { destinationNames } from '@/lib/geo';
import { canAdd } from '@/lib/plan';
import { useTrip } from '@/lib/queries';
import type { Kind } from '@/lib/types';
import { color } from '@/theme';
import { ActivitiesTab } from '@/trip/ActivitiesTab';
import { ExpensesTab } from '@/trip/ExpensesTab';
import { PlanTab } from '@/trip/PlanTab';
import { addItem, AddMenu } from '@/trip/shared';
import { StayTab } from '@/trip/StayTab';
import { TicketsTab } from '@/trip/TicketsTab';
import { TransportTab } from '@/trip/TransportTab';

const TABS = {
  plan: { label: 'Plan', icon: 'calendar-text', Body: PlanTab },
  transport: { label: 'Transport', icon: 'train-car', Body: TransportTab },
  stay: { label: 'Stay', icon: 'bed', Body: StayTab },
  activities: { label: 'Activities', icon: 'map-marker-star', Body: ActivitiesTab },
  tickets: { label: 'Tickets', icon: 'ticket-confirmation', Body: TicketsTab },
  expenses: { label: 'Expenses', icon: 'cash', Body: ExpensesTab },
} satisfies Record<string, { label: string; icon: IconName; Body: unknown }>;
type Tab = keyof typeof TABS;

/** What the hot button adds on each tab. Without a kind it asks. */
const HOT: Record<Tab, { label: string; kind?: Kind }> = {
  plan: { label: 'Add' },
  transport: { label: 'Transport', kind: 'transport' },
  stay: { label: 'Stay', kind: 'stay' },
  activities: { label: 'Activity', kind: 'activity' },
  tickets: { label: 'Add' },
  expenses: { label: 'Expense', kind: 'expense' },
};

export default function TripScreen() {
  const { id, add } = useLocalSearchParams<{ id: string; add?: string }>();
  const { data: trip, error, refetch, isRefetchError } = useTrip(id);
  const { bottom } = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('plan');
  const [menu, setMenu] = useState<{ day?: string } | null>(add ? {} : null);
  const closeMenu = useCallback(() => setMenu(null), []);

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
  const hot = HOT[tab];
  return (
    <View style={styles.screen}>
      <SignHeader
        left={<BackButton />}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`People on this trip: ${trip.passengers.length}`}
            onPress={() => router.push({ pathname: '/trip/[id]/people', params: { id } })}
            style={styles.people}>
            <AvatarStack people={trip.passengers} ring={color.ink} tint={color.sign} />
            <Icon name="account-plus" size={20} tint={color.sign} />
          </Pressable>
        }>
        <Type as="hero" numberOfLines={2}>
          {trip.name}
        </Type>
        <Type as="strong">
          {destinationNames(trip.destinations)}, {formatRange(trip.startDate, trip.endDate)}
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
              <Type as="small" tint={on ? color.ink : '#FFFFFF'} numberOfLines={1} style={styles.tabLabel}>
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
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 100 }]}>
        <Body trip={trip} openMenu={(day) => setMenu({ day })} />
      </ScrollView>
      {canAdd(trip) && <HotButton label={hot.label} onPress={() => (hot.kind ? addItem(trip, hot.kind) : setMenu({}))} />}
      {menu && <AddMenu trip={trip} day={menu.day} onClose={closeMenu} />}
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
    paddingLeft: 10,
    paddingRight: 14,
    marginRight: 10,
    borderRadius: 6,
    backgroundColor: color.ink,
  },
  tabs: { flexDirection: 'row', backgroundColor: color.ink, padding: 5, gap: 2 },
  tab: { flexGrow: 1, paddingHorizontal: 2, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 6 },
  // Six labels have to fit across a phone.
  tabLabel: { fontSize: 12.5 },
  tabOn: { backgroundColor: color.sign },
  content: { padding: 16, gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
});
