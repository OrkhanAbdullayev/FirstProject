import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, AvatarStack } from '@/components/Avatar';
import { Sheet, SheetRow } from '@/components/Sheet';
import {
  Button,
  Empty,
  ErrorNote,
  HotButton,
  Icon,
  IconButton,
  OfflineStrip,
  Pending,
  Segments,
  SignHeader,
  Type,
  type IconName,
} from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { formatRange, parts, shortMonth, today, tripStatus } from '@/lib/dates';
import { destinationNames } from '@/lib/geo';
import { canEdit, tripToAddTo } from '@/lib/plan';
import { useAction, usePeople, useTrips } from '@/lib/queries';
import { useSession } from '@/lib/session';
import type { MyInvite, TripSummary } from '@/lib/types';
import { color } from '@/theme';
import { AddMenu } from '@/trip/shared';

type Tab = 'future' | 'active' | 'archive';
const TABS: { value: Tab; label: string }[] = [
  { value: 'future', label: 'Future' },
  { value: 'active', label: 'Active' },
  { value: 'archive', label: 'Archive' },
];
const PHASES = { future: 'upcoming', active: 'now', archive: 'past' } as const;
const EMPTY = {
  future: { title: 'No trips ahead', hint: 'Start one, or enter the code a friend sent you.' },
  active: { title: 'No trip right now', hint: 'A trip moves here on the day it starts.' },
  archive: { title: 'Nothing in the archive', hint: 'Trips move here after their last day.' },
};

export default function Trips() {
  const { data, error, refetch, isRefetchError } = useTrips();
  const { data: people } = usePeople();
  const { user } = useSession();
  const { bottom } = useSafeAreaInsets();
  const [chosen, setChosen] = useState<Tab | null>(null);
  const [menu, setMenu] = useState<{ kind: 'add' | 'more' | 'delete'; trip: TripSummary } | null>(null);
  const close = useCallback(() => setMenu(null), []);

  const all = (data?.trips ?? []).map((trip) => ({ trip, status: tripStatus(trip.startDate, trip.endDate) }));
  const trips = all.filter((t) => !t.trip.hidden);
  const now = trips.filter((t) => t.status.phase === 'now');
  const tab = chosen ?? (now.length > 0 ? 'active' : 'future');
  const shown = trips.filter((t) => t.status.phase === PHASES[tab]);
  if (tab === 'archive') shown.reverse();
  const removed = tab === 'archive' ? all.filter((t) => t.trip.hidden) : [];
  const addTo = tripToAddTo(now.map((t) => t.trip), today());

  return (
    <View style={styles.screen}>
      <SignHeader
        right={
          <Pressable accessibilityRole="button" accessibilityLabel="Profile" onPress={() => router.push('/profile')} style={styles.me}>
            <Avatar person={people?.me ?? { name: user?.name ?? '', avatar: null }} size={38} />
          </Pressable>
        }>
        <Type as="hero">Your trips</Type>
      </SignHeader>
      {isRefetchError && <OfflineStrip />}
      <ScrollView
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void refetch()} />}
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 100 }]}>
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
            <Segments options={TABS} value={tab} onChange={setChosen} />
            {shown.length === 0 && removed.length === 0 && <Empty icon="sign-direction" {...EMPTY[tab]} />}
            {shown.map((t) => (
              <TripRow
                key={t.trip.id}
                {...t}
                onMore={() => setMenu({ kind: 'more', trip: t.trip })}
                onDelete={() => setMenu({ kind: 'delete', trip: t.trip })}
              />
            ))}
            {removed.length > 0 && (
              <Type as="heading" style={styles.section}>
                Removed from your list
              </Type>
            )}
            {removed.map(({ trip }) => (
              <Removed key={trip.id} trip={trip} />
            ))}
            {tab !== 'archive' && (
              <View style={styles.actions}>
                {addTo && <Button label="New trip" icon="plus" kind="plain" onPress={() => router.push('/trip/new')} style={styles.flex} />}
                <Button label="Join with code" kind="plain" onPress={() => router.push('/join')} style={styles.flex} />
              </View>
            )}
          </>
        )}
      </ScrollView>
      {data &&
        (addTo ? (
          <HotButton label="Add" onPress={() => setMenu({ kind: 'add', trip: addTo })} />
        ) : (
          <HotButton label="New trip" onPress={() => router.push('/trip/new')} />
        ))}
      {menu?.kind === 'add' && <AddMenu trip={menu.trip} title={`Add to ${menu.trip.name}`} onClose={close} />}
      {menu?.kind === 'more' && (
        <Sheet title={menu.trip.name} onClose={close}>
          {canEdit(menu.trip) && (
            <SheetRow
              icon="pencil"
              label="Edit trip"
              onPress={() => {
                close();
                editTrip(menu.trip);
              }}
            />
          )}
          <SheetRow icon="delete-outline" label="Delete trip" danger onPress={() => setMenu({ kind: 'delete', trip: menu.trip })} />
        </Sheet>
      )}
      {menu?.kind === 'delete' && <DeleteTrip trip={menu.trip} onClose={close} />}
    </View>
  );
}

const editTrip = (trip: TripSummary) => router.push({ pathname: '/trip/[id]/edit', params: { id: trip.id } });

/** Only the owner can delete a trip for everyone. Others take it off their own list. */
function DeleteTrip({ trip, onClose }: { trip: TripSummary; onClose: () => void }) {
  const hide = useAction(() => api('PUT', `/trips/${trip.id}/hidden`, { hidden: true }));
  const remove = useAction(() => api('DELETE', `/trips/${trip.id}`));
  return (
    <Sheet title={`Delete ${trip.name}?`} onClose={onClose}>
      <SheetRow
        icon="eye-off-outline"
        label="Only for me"
        hint="It leaves your list. The others keep it, and you can restore it from the archive."
        onPress={async () => {
          if (await hide.run()) onClose();
        }}
      />
      {trip.role === 'owner' && (
        <SheetRow
          icon="delete-forever-outline"
          label="For everyone"
          hint="Its plan, tickets and expenses are gone for good."
          danger
          onPress={() =>
            confirm(`Delete ${trip.name} for everyone?`, 'This cannot be undone.', 'Delete', async () => {
              if (await remove.run()) onClose();
            })
          }
        />
      )}
      <ErrorNote message={hide.error ?? remove.error} />
    </Sheet>
  );
}

function Removed({ trip }: { trip: TripSummary }) {
  const restore = useAction(() => api('PUT', `/trips/${trip.id}/hidden`, { hidden: false }));
  return (
    <View style={styles.removed}>
      <View style={styles.flex}>
        <Type as="strong">{trip.name}</Type>
        <Type as="small" tint={color.muted}>
          {formatRange(trip.startDate, trip.endDate)}
        </Type>
        <ErrorNote message={restore.error} />
      </View>
      <Button label="Restore" kind="plain" busy={restore.busy} onPress={() => void restore.run()} />
    </View>
  );
}

function TripRow({
  trip,
  status,
  onMore,
  onDelete,
}: {
  trip: TripSummary;
  status: ReturnType<typeof tripStatus>;
  onMore: () => void;
  onDelete: () => void;
}) {
  const past = status.phase === 'past';
  // Letting go of a swipe must not count as a tap on the trip.
  const swiped = useRef(false);
  const startSwipe = () => {
    swiped.current = true;
  };
  const endSwipe = () => {
    swiped.current = false;
  };
  const action = (label: string, icon: IconName, fill: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} ${trip.name}`} onPress={onPress} style={[styles.swipe, { backgroundColor: fill }]}>
      <Icon name={icon} tint="#FFFFFF" />
      <Type as="small" tint="#FFFFFF">
        {label}
      </Type>
    </Pressable>
  );
  return (
    <ReanimatedSwipeable
      friction={1.5}
      overshootRight={false}
      onSwipeableOpenStartDrag={startSwipe}
      onSwipeableCloseStartDrag={startSwipe}
      onSwipeableOpen={endSwipe}
      onSwipeableClose={endSwipe}
      containerStyle={styles.swipeable}
      renderRightActions={(_progress, _drag, row) => (
        <View style={styles.swipes}>
          {canEdit(trip) &&
            action('Edit', 'pencil', color.plane, () => {
              row.close();
              editTrip(trip);
            })}
          {action('Delete', 'delete-outline', color.danger, () => {
            row.close();
            onDelete();
          })}
        </View>
      )}>
      <View style={[styles.trip, past && styles.tripPast]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (!swiped.current) router.push({ pathname: '/trip/[id]', params: { id: trip.id } });
          }}
          style={({ pressed }) => [styles.tripMain, pressed && { opacity: 0.85 }]}>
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
              {trip.passengers.length > 1 && (
                <AvatarStack people={trip.passengers} ring={past ? color.card : color.ink} tint={past ? color.muted : '#FFFFFF'} />
              )}
            </View>
          </View>
        </Pressable>
        <IconButton name="dots-vertical" label={`More for ${trip.name}`} tint={past ? color.muted : '#FFFFFF'} onPress={onMore} />
      </View>
    </ReanimatedSwipeable>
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
        {{ editor: 'You will be able to add and change things.', contributor: 'You will be able to add things.', viewer: 'You will be able to view the plan.' }[invite.role]}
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
  me: { width: 44, height: 44, marginRight: 10, alignItems: 'center', justifyContent: 'center' },
  swipeable: { borderRadius: 10 },
  swipes: { flexDirection: 'row', gap: 6, paddingLeft: 6 },
  swipe: { width: 76, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 10 },
  trip: { flexDirection: 'row', borderRadius: 10, backgroundColor: color.ink },
  tripPast: { backgroundColor: color.card },
  tripMain: { flex: 1, flexDirection: 'row', gap: 16, paddingVertical: 16, paddingLeft: 16 },
  removed: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 10, backgroundColor: color.card },
  date: { width: 44, alignItems: 'center' },
  dateDay: { fontSize: 38, lineHeight: 38 },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 28, marginTop: 8 },
  invite: { padding: 16, gap: 4, borderRadius: 8, backgroundColor: color.card, borderWidth: 2, borderColor: color.sign },
});
