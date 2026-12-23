import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Empty, ErrorNote, Icon, IconButton, OfflineStrip, Pending, SignHeader, Type } from '@/components/ui';
import { api } from '@/lib/api';
import { formatRange, parts, shortMonth, tripStatus } from '@/lib/dates';
import { destinationNames } from '@/lib/geo';
import { useAction, useTrips } from '@/lib/queries';
import type { MyInvite, TripSummary } from '@/lib/types';
import { color } from '@/theme';

export default function Trips() {
  const { data, error, refetch, isRefetchError } = useTrips();
  const { bottom } = useSafeAreaInsets();
  const trips = (data?.trips ?? []).map((trip) => ({ trip, status: tripStatus(trip.startDate, trip.endDate) }));
  const current = trips.filter((t) => t.status.phase !== 'past');
  const past = trips.filter((t) => t.status.phase === 'past').reverse();

  return (
    <View style={styles.screen}>
      <SignHeader right={<IconButton name="account-circle-outline" label="Profile" onPress={() => router.push('/profile')} />}>
        <Type as="hero">Your trips</Type>
      </SignHeader>
      {isRefetchError && <OfflineStrip />}
      <ScrollView
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void refetch()} />}
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 32 }]}>
        {!data ? (
          <Pending error={error?.message ?? null} onRetry={() => void refetch()} />
        ) : (
          <>
            {data.invites.map((invite) => (
              <InviteCard key={invite.id} invite={invite} />
            ))}
            {data.personRequests.map((request) => (
              <PersonRequest key={request.id} {...request} />
            ))}
            {trips.length === 0 && (
              <Empty
                icon="sign-direction"
                title="No trips yet"
                hint="Start one, or enter the code a friend sent you."
              />
            )}
            {current.map((t) => (
              <TripRow key={t.trip.id} {...t} />
            ))}
            <View style={styles.actions}>
              <Button label="New trip" icon="plus" onPress={() => router.push('/trip/new')} style={styles.flex} />
              <Button label="Join with code" kind="plain" onPress={() => router.push('/join')} style={styles.flex} />
            </View>
            {past.length > 0 && (
              <Type as="heading" style={styles.section}>
                Past trips
              </Type>
            )}
            {past.map((t) => (
              <TripRow key={t.trip.id} {...t} />
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function TripRow({ trip, status }: { trip: TripSummary; status: ReturnType<typeof tripStatus> }) {
  const past = status.phase === 'past';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } })}
      style={({ pressed }) => [styles.trip, past && styles.tripPast, pressed && { opacity: 0.85 }]}>
      <View style={styles.date}>
        <Type as="title" tint={past ? color.muted : color.sign} style={styles.dateDay}>
          {parts(trip.startDate).day}
        </Type>
        <Type as="strong" tint={past ? color.muted : color.sign}>
          {shortMonth(trip.startDate)}
        </Type>
      </View>
      <View style={styles.flex}>
        <Type as="title" tint={past ? color.ink : '#FFFFFF'} numberOfLines={2}>
          {trip.name}
        </Type>
        <Type tint={past ? color.muted : color.onInkMuted} numberOfLines={1}>
          {destinationNames(trip.destinations)}, {formatRange(trip.startDate, trip.endDate)}
        </Type>
        <View style={styles.meta}>
          <Type as="small" tint={past ? color.muted : status.phase === 'now' ? color.sign : '#FFFFFF'}>
            {status.label}
          </Type>
          {trip.passengerCount > 1 && (
            <View style={styles.friends}>
              <Icon name="account-multiple" size={16} tint={past ? color.muted : color.onInkMuted} />
              <Type as="small" tint={past ? color.muted : color.onInkMuted}>
                {trip.passengerCount}
              </Type>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
}

function InviteCard({ invite }: { invite: MyInvite }) {
  const accept = useAction(async () => {
    const { tripId } = await api<{ tripId: string }>('POST', `/invites/${invite.id}/accept`);
    router.push({ pathname: '/trip/[id]', params: { id: tripId } });
  });
  const decline = useAction(() => api('POST', `/invites/${invite.id}/decline`));
  return (
    <View style={styles.invite}>
      <Type as="small" tint={color.muted}>
        {invite.invitedBy} invited you
      </Type>
      <Type as="title">{invite.tripName}</Type>
      <Type tint={color.muted}>
        {destinationNames(invite.destinations)}, {formatRange(invite.startDate, invite.endDate)}.{' '}
        {invite.role === 'editor' ? 'You will be able to change the plan.' : 'You will be able to view the plan.'}
      </Type>
      <ErrorNote message={accept.error ?? decline.error} />
      <View style={styles.actions}>
        <Button label="Join trip" kind="sign" busy={accept.busy} onPress={() => void accept.run()} style={styles.flex} />
        <Button label="Decline" kind="plain" busy={decline.busy} onPress={() => void decline.run()} style={styles.flex} />
      </View>
    </View>
  );
}

function PersonRequest({ id, name }: { id: string; name: string }) {
  const accept = useAction(() => api('POST', `/people/requests/${id}/accept`));
  const decline = useAction(() => api('POST', `/people/requests/${id}/decline`));
  return (
    <View style={styles.invite}>
      <Type as="title">{name} wants to add you as a passenger</Type>
      <Type tint={color.muted}>
        If you agree, {name} can see your phone number, email, date of birth and passport details, to book tickets for
        you. You can stop this in your profile at any time.
      </Type>
      <ErrorNote message={accept.error ?? decline.error} />
      <View style={styles.actions}>
        <Button label="Agree" kind="sign" busy={accept.busy} onPress={() => void accept.run()} style={styles.flex} />
        <Button label="Decline" kind="plain" busy={decline.busy} onPress={() => void decline.run()} style={styles.flex} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: color.floor },
  content: { padding: 16, gap: 10, width: '100%', maxWidth: 640, alignSelf: 'center' },
  section: { marginTop: 18 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  trip: { flexDirection: 'row', gap: 16, padding: 16, borderRadius: 8, backgroundColor: color.ink },
  tripPast: { backgroundColor: 'transparent', borderWidth: 1, borderColor: color.line },
  date: { width: 44, alignItems: 'center' },
  dateDay: { fontSize: 38, lineHeight: 38 },
  meta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  friends: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  invite: { padding: 16, gap: 4, borderRadius: 8, backgroundColor: color.card, borderWidth: 2, borderColor: color.sign },
});
