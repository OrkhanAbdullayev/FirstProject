import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton, Button, Choice, ErrorNote, Field, Icon, IconButton, Labelled, SignHeader, Type } from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { useAction, usePeople } from '@/lib/queries';
import { useUserId } from '@/lib/session';
import type { Person, ShareRole, Trip } from '@/lib/types';
import { color, font } from '@/theme';
import { TripLoader } from '@/trip/TripLoader';
import { ROLES, SHARE_ROLES } from '@/trip/labels';

export default function PeopleScreen() {
  return <TripLoader title="People">{(trip) => <People trip={trip} />}</TripLoader>;
}

function People({ trip }: { trip: Trip }) {
  const { bottom } = useSafeAreaInsets();
  const userId = useUserId();
  const isOwner = trip.role === 'owner';
  const path = `/trips/${trip.id}`;
  const setRole = useAction((id: string, role: ShareRole) => api('PUT', `${path}/members/${id}`, { role }));
  const remove = useAction((id: string) => api('DELETE', `${path}/members/${id}`));
  const leave = useAction(async () => {
    await api('DELETE', `${path}/members/${userId}`);
    router.dismissTo('/');
  });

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
        <Passengers trip={trip} />
        {isOwner && <InviteByEmail trip={trip} />}
        {isOwner && <JoinCode trip={trip} />}

        <View style={styles.card}>
          <Type as="heading">Who can open this trip</Type>
          {trip.members.map((member) => (
            <View key={member.id} style={styles.member}>
              <View style={styles.row}>
                <Type as="strong" style={styles.flex}>
                  {member.name}
                  {member.id === userId ? ' (you)' : ''}
                </Type>
                {isOwner && member.role !== 'owner' ? (
                  <IconButton
                    name="account-remove-outline"
                    label={`Remove ${member.name}`}
                    tint={color.danger}
                    onPress={() =>
                      confirm(`Remove ${member.name}?`, 'They will no longer see this trip. They stay on the passenger list until you take them off.', 'Remove', () => void remove.run(member.id))
                    }
                  />
                ) : (
                  <Type tint={color.muted}>{ROLES[member.role]}</Type>
                )}
              </View>
              {isOwner && member.role !== 'owner' && (
                <Choice<ShareRole>
                  options={[...SHARE_ROLES]}
                  value={member.role}
                  onChange={(role) => void setRole.run(member.id, role)}
                />
              )}
            </View>
          ))}
          <ErrorNote message={setRole.error ?? remove.error} />
        </View>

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

function Passengers({ trip }: { trip: Trip }) {
  const canEdit = trip.role !== 'viewer';
  const { data } = usePeople();
  const add = useAction((personId: string) => api('POST', `/trips/${trip.id}/passengers`, { personId }));
  const remove = useAction((id: string) => api('DELETE', `/trips/${trip.id}/passengers/${id}`));
  const onTrip = (person: Person) =>
    trip.passengers.some((p) => p.personId === person.id || (person.userId !== null && p.userId === person.userId));
  const all = data ? [data.me, ...data.people] : [];
  const available = all.filter((person) => !onTrip(person));
  const askRemove = (id: string, name: string) =>
    confirm(`Take ${name} off this trip?`, 'They are also removed from its tickets, stays and expenses.', 'Take off', () => void remove.run(id));

  return (
    <View style={styles.card}>
      <Type as="heading">Passengers</Type>
      {trip.passengers.map(({ id, name, personId }) => (
        <View key={id} style={styles.row}>
          <Icon name="account" tint={color.muted} />
          <Type as="strong" style={styles.flex}>
            {name}
          </Type>
          {personId && (
            <IconButton
              name="card-account-details-outline"
              label={`Details of ${name}`}
              onPress={() => router.push({ pathname: '/person', params: { id: personId } })}
            />
          )}
          {canEdit && <IconButton name="close" label={`Take ${name} off this trip`} onPress={() => askRemove(id, name)} />}
        </View>
      ))}
      <ErrorNote message={add.error ?? remove.error} />
      {canEdit && available.length > 0 && (
        <Labelled label="Add from your profile">
          <Choice
            options={available.map((p) => ({ value: p.id, label: p.name, icon: 'plus' as const }))}
            value={null}
            onChange={(personId) => void add.run(personId)}
          />
        </Labelled>
      )}
      {canEdit && (
        <Button
          label="New passenger"
          icon="account-plus"
          kind="plain"
          onPress={() => router.push({ pathname: '/person', params: { tripId: trip.id } })}
        />
      )}
    </View>
  );
}

function InviteByEmail({ trip }: { trip: Trip }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<ShareRole>('editor');
  const invite = useAction(() => api('POST', `/trips/${trip.id}/invites`, { email, role }));
  const cancel = useAction((id: string) => api('DELETE', `/trips/${trip.id}/invites/${id}`));

  async function send() {
    if (await invite.run()) setEmail('');
  }

  return (
    <View style={styles.card}>
      <Type as="heading">Share with a friend</Type>
      <Type tint={color.muted}>The invitation appears in their Tripboard app when they sign in with this email. No email is sent.</Type>
      <Field
        label="Friend's email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        onSubmitEditing={() => void send()}
      />
      <Choice<ShareRole> options={[...SHARE_ROLES]} value={role} onChange={setRole} />
      <ErrorNote message={invite.error ?? cancel.error} />
      <Button label="Invite" icon="account-plus" busy={invite.busy} onPress={() => void send()} />
      {trip.invites.map((pending) => (
        <View key={pending.id} style={styles.row}>
          <View style={styles.flex}>
            <Type as="strong">{pending.email}</Type>
            <Type as="small" tint={color.muted}>
              Invited, {ROLES[pending.role].toLowerCase()}
            </Type>
          </View>
          <IconButton name="close" label={`Cancel invitation for ${pending.email}`} onPress={() => void cancel.run(pending.id)} />
        </View>
      ))}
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
        Send one code to a whole group. Anyone who enters it can view the trip, including tickets and expenses. You choose who can edit.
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  member: { gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: color.line },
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
