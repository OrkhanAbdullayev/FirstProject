import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { BackButton, Button, Choice, ErrorNote, Field, Icon, IconButton, Labelled, SignHeader, Type } from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { amountText, formatMoney, parseMoney } from '@/lib/money';
import { canEdit } from '@/lib/plan';
import { useAction, usePeople } from '@/lib/queries';
import { useUserId } from '@/lib/session';
import type { Passenger, People as PeopleData, Role, ShareRole, Trip } from '@/lib/types';
import { color, font } from '@/theme';
import { InviteFields } from '@/trip/InviteFields';
import { TripLoader } from '@/trip/TripLoader';
import { ROLES, SHARE_ROLES } from '@/trip/labels';

export default function PeopleScreen() {
  return <TripLoader title="People">{(trip) => <People trip={trip} />}</TripLoader>;
}

function People({ trip }: { trip: Trip }) {
  const { bottom } = useSafeAreaInsets();
  const { data } = usePeople();
  const [open, setOpen] = useState<string | null>(null);
  const isOwner = trip.role === 'owner';
  const cancel = useAction((id: string) => api('DELETE', `/trips/${trip.id}/invites/${id}`));
  const leave = useAction(async () => {
    await api('DELETE', `/trips/${trip.id}/members/me`);
    router.dismissTo('/');
  });
  const newcomers = trip.invites.filter((invite) => !trip.passengers.some((p) => p.id === invite.passengerId));

  return (
    <View style={styles.screen}>
      <SignHeader left={<BackButton />}>
        <Type as="title">People on this trip</Type>
        <Type>{trip.name}</Type>
      </SignHeader>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 32 }]}>
        <View style={styles.list}>
          {trip.passengers.map((passenger) => (
            <PassengerRow
              key={passenger.id}
              trip={trip}
              passenger={passenger}
              open={open === passenger.id}
              onToggle={() => setOpen(open === passenger.id ? null : passenger.id)}
            />
          ))}
          {newcomers.map((invite) => (
            <View key={invite.id} style={styles.row}>
              <Icon name="email-outline" tint={color.muted} />
              <View style={styles.flex}>
                <Type as="strong">{invite.email}</Type>
                <Type as="small" tint={color.muted}>
                  Invited, {ROLES[invite.role].toLowerCase()}
                </Type>
              </View>
              {isOwner && <IconButton name="close" label={`Cancel invitation for ${invite.email}`} onPress={() => void cancel.run(invite.id)} />}
            </View>
          ))}
          <ErrorNote message={cancel.error} />
        </View>

        {canEdit(trip) && <AddPassengers trip={trip} people={data} />}
        {isOwner && (
          <View style={styles.card}>
            <Type as="heading">Invite by email</Type>
            <Type tint={color.muted}>It appears in their Tripboard app when they sign in with this email. No email is sent.</Type>
            <InviteFields trip={trip} />
          </View>
        )}
        {isOwner && <JoinCode trip={trip} />}

        {!isOwner && (
          <>
            <Button
              label="Leave trip"
              kind="danger"
              busy={leave.busy}
              onPress={() =>
                confirm('Leave this trip?', 'You will need a new invitation to see it again.', 'Leave', () => void leave.run())
              }
            />
            <ErrorNote message={leave.error} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** One person. Opens to show what they may do, their budget and how to take them off. */
function PassengerRow({
  trip,
  passenger,
  open,
  onToggle,
}: {
  trip: Trip;
  passenger: Passenger;
  open: boolean;
  onToggle: () => void;
}) {
  const me = useUserId();
  const role = trip.members.find((m) => m.id === passenger.userId)?.role;
  const invite = trip.invites.find((i) => i.passengerId === passenger.id);
  const limit = passenger.budget ?? trip.budget;
  const access = role ? ROLES[role] : invite ? `Invited, ${ROLES[invite.role].toLowerCase()}` : 'Cannot open the trip';
  const canOpen = canEdit(trip) || passenger.personId !== null;
  return (
    <View style={styles.person}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${passenger.name}, ${access}`}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        disabled={!canOpen}
        onPress={onToggle}
        style={styles.row}>
        <Avatar person={passenger} size={40} />
        <View style={styles.flex}>
          <Type as="strong">
            {passenger.name}
            {passenger.userId === me ? ' (you)' : ''}
          </Type>
          <Type as="small" tint={color.muted}>
            {[access, limit !== null && `budget ${formatMoney(limit, trip.currency)}`].filter(Boolean).join(', ')}
          </Type>
        </View>
        {canOpen && <Icon name={open ? 'chevron-up' : 'chevron-down'} tint={color.muted} />}
      </Pressable>
      {open && (
        <View style={styles.details}>
          {trip.role === 'owner' && role !== 'owner' && <Access trip={trip} passenger={passenger} role={role ?? null} />}
          {canEdit(trip) && <Budget trip={trip} passenger={passenger} />}
          {passenger.personId && (
            <Button
              label="Travel details"
              icon="card-account-details-outline"
              kind="plain"
              onPress={() => router.push({ pathname: '/person', params: { id: passenger.personId! } })}
            />
          )}
          {canEdit(trip) && role !== 'owner' && (trip.role === 'owner' || !role) && (
            <TakeOff trip={trip} passenger={passenger} hasAccess={role !== undefined} />
          )}
        </View>
      )}
    </View>
  );
}

/** What someone may do on the trip. Only the owner decides. */
function Access({ trip, passenger, role }: { trip: Trip; passenger: Passenger; role: Role | null }) {
  const { data } = usePeople();
  const path = `/trips/${trip.id}/passengers/${passenger.id}/access`;
  const set = useAction((value: ShareRole | 'none') => api('PUT', path, { role: value === 'none' ? null : value }));
  const cancel = useAction((id: string) => api('DELETE', `/trips/${trip.id}/invites/${id}`));
  const invite = trip.invites.find((i) => i.passengerId === passenger.id);

  if (invite) {
    return (
      <>
        <Type tint={color.muted}>
          Waiting for {invite.email ?? passenger.name} to accept. {ROLES[invite.role]} after that.
        </Type>
        <ErrorNote message={cancel.error} />
        <Button label="Cancel invitation" kind="plain" busy={cancel.busy} onPress={() => void cancel.run(invite.id)} />
      </>
    );
  }
  if (!passenger.userId) {
    return (
      <>
        <Type tint={color.muted}>Does {passenger.name} use Tripboard? Invite them to give them access.</Type>
        <InviteFields trip={trip} passengerId={passenger.id} email={data?.people.find((p) => p.id === passenger.personId)?.email} />
      </>
    );
  }
  const value = (role ?? 'none') as ShareRole | 'none';
  return (
    <Labelled label="Access to this trip">
      <Choice<ShareRole | 'none'>
        options={[{ value: 'none', label: 'No access' }, ...SHARE_ROLES]}
        value={value}
        onChange={(next) => {
          if (next !== value) void set.run(next);
        }}
      />
      <Type as="small" tint={color.muted}>
        {value === 'none' ? 'On the passenger list, but cannot see the trip.' : SHARE_ROLES.find((r) => r.value === value)!.hint}
      </Type>
      <ErrorNote message={set.error} />
    </Labelled>
  );
}

function Budget({ trip, passenger }: { trip: Trip; passenger: Passenger }) {
  const [text, setText] = useState(passenger.budget === null ? '' : amountText(passenger.budget, trip.currency));
  const typed = text.trim() ? parseMoney(text, trip.currency) : null;
  const changed = text.trim() ? typed !== passenger.budget : passenger.budget !== null;
  const [problem, setProblem] = useState<string | null>(null);
  const save = useAction((budget: number | null) => api('PUT', `/trips/${trip.id}/passengers/${passenger.id}/budget`, { budget }));

  function submit() {
    if (text.trim() && typed === null) return setProblem('Enter the budget as a number, like 1500');
    setProblem(null);
    void save.run(typed);
  }

  return (
    <>
      <Field
        label={`Own budget in ${trip.currency}`}
        value={text}
        onChangeText={setText}
        keyboardType="decimal-pad"
        placeholder={trip.budget === null ? 'Not set' : `Same as the trip: ${formatMoney(trip.budget, trip.currency)}`}
      />
      <ErrorNote message={problem ?? save.error} />
      {changed && <Button label="Save budget" busy={save.busy} onPress={submit} />}
    </>
  );
}

function TakeOff({ trip, passenger, hasAccess }: { trip: Trip; passenger: Passenger; hasAccess: boolean }) {
  const remove = useAction(() => api('DELETE', `/trips/${trip.id}/passengers/${passenger.id}`));
  return (
    <>
      <ErrorNote message={remove.error} />
      <Button
        label={`Take ${passenger.name} off this trip`}
        kind="danger"
        busy={remove.busy}
        onPress={() =>
          confirm(
            `Take ${passenger.name} off this trip?`,
            `They are also removed from its tickets, stays and expenses.${
              hasAccess ? ' They can no longer see the trip, and its code stops working.' : ''
            }`,
            'Take off',
            () => void remove.run(),
          )
        }
      />
    </>
  );
}

function AddPassengers({ trip, people }: { trip: Trip; people: PeopleData | undefined }) {
  const add = useAction((body: { personId: string } | { userId: string }) => api('POST', `/trips/${trip.id}/passengers`, body));
  const onTrip = (id: string, userId: string | null) =>
    trip.passengers.some((p) => p.personId === id || (userId !== null && p.userId === userId));
  const persons = people ? [people.me, ...people.people].filter((p) => !onTrip(p.id, p.userId)) : [];
  const fellows = people?.fellows.filter((f) => !onTrip(f.id, f.id)) ?? [];
  return (
    <View style={styles.card}>
      <Type as="heading">Add passengers</Type>
      {persons.length + fellows.length > 0 && (
        <Choice
          options={[...persons, ...fellows].map((p) => ({ value: p.id, label: p.name, person: p }))}
          value={null}
          onChange={(id) => void add.run(fellows.some((f) => f.id === id) ? { userId: id } : { personId: id })}
        />
      )}
      <ErrorNote message={add.error} />
      <Button
        label="New passenger"
        icon="account-plus"
        kind="plain"
        onPress={() => router.push({ pathname: '/person', params: { tripId: trip.id } })}
      />
    </View>
  );
}

function JoinCode({ trip }: { trip: Trip }) {
  const create = useAction(() => api('POST', `/trips/${trip.id}/join-code`));
  const disable = useAction(() => api('DELETE', `/trips/${trip.id}/join-code`));
  const code = trip.joinCode && `${trip.joinCode.slice(0, 4)}-${trip.joinCode.slice(4)}`;
  const share = () =>
    // Rejects when the person closes the sheet on the web, which is fine.
    Share.share({
      message: `Join my trip "${trip.name}" in Tripboard. Tap "Join with code" and enter ${code}`,
    }).catch(() => {});

  return (
    <View style={styles.card}>
      <Type as="heading">Trip code</Type>
      <Type tint={color.muted}>
        Send one code to a whole group. Anyone who enters it can view the trip, including tickets and expenses. You choose who can add or edit.
      </Type>
      {code && (
        <Type selectable style={styles.code}>
          {code}
        </Type>
      )}
      <ErrorNote message={create.error ?? disable.error} />
      {code ? (
        <>
          <Button label="Send code" icon="share-variant" onPress={() => void share()} />
          <Button label="Turn off code" kind="plain" busy={disable.busy} onPress={() => void disable.run()} />
        </>
      ) : (
        <Button label="Create code" kind="plain" busy={create.busy} onPress={() => void create.run()} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: color.floor },
  content: { padding: 16, gap: 14, width: '100%', maxWidth: 640, alignSelf: 'center' },
  card: { padding: 16, gap: 14, borderRadius: 8, backgroundColor: color.card },
  list: { paddingHorizontal: 16, paddingVertical: 6, borderRadius: 8, backgroundColor: color.card },
  person: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 },
  details: { gap: 14, paddingBottom: 18 },
  code: {
    fontFamily: font.signBold,
    fontSize: 40,
    lineHeight: 48,
    letterSpacing: 3,
    textAlign: 'center',
    paddingVertical: 10,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: color.sign,
  },
});
