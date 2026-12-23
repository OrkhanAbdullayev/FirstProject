import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DateField } from '@/components/DateField';
import { CountryField } from '@/components/Search';
import { Button, ErrorNote, Field, FormScreen, goBack, Pending, Type } from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { formatDate, today } from '@/lib/dates';
import { countryName } from '@/lib/geo';
import { useAction, usePeople } from '@/lib/queries';
import { useSession } from '@/lib/session';
import type { Person, PersonInput } from '@/lib/types';
import { color } from '@/theme';

const BLANK: PersonInput = {
  name: '',
  phone: '',
  email: '',
  birthDate: null,
  nationality: '',
  passportNumber: '',
  passportExpiry: null,
  frequentFlyer: '',
  notes: '',
};

/** Travel details: `id` is "me", a passenger, or missing for a new one. */
export default function PersonScreen() {
  const { id, tripId } = useLocalSearchParams<{ id?: string; tripId?: string }>();
  const { data, error, refetch } = usePeople();
  if (!id) return <Form tripId={tripId} />;
  if (!data) {
    return (
      <FormScreen title="Travel details">
        <Pending error={error?.message ?? null} onRetry={() => void refetch()} />
      </FormScreen>
    );
  }
  const isMe = id === 'me' || id === data.me.id;
  const person = isMe ? data.me : data.people.find((p) => p.id === id);
  if (person && !isMe && person.userId) return <Connected person={person} />;
  return <Form person={person} isMe={isMe} />;
}

function Form({ person, isMe = false, tripId }: { person?: Person; isMe?: boolean; tripId?: string }) {
  const { user, rename } = useSession();
  const [draft, setDraft] = useState<PersonInput>(person ?? BLANK);
  const set = (patch: Partial<PersonInput>) => setDraft((d) => ({ ...d, ...patch }));
  const save = useAction(async () => {
    if (isMe) {
      await api('PUT', '/me', draft);
      if (user && draft.name.trim() !== user.name) await rename(draft.name.trim());
    } else if (person) {
      await api('PUT', `/people/${person.id}`, draft);
    } else {
      const { id } = await api<{ id: string }>('POST', '/people', draft);
      if (tripId) await api('POST', `/trips/${tripId}/passengers`, { personId: id });
    }
  });

  return (
    <FormScreen title={isMe ? 'My travel details' : person ? 'Passenger' : 'New passenger'}>
      {!isMe && !person && (
        <Type tint={color.muted}>Only the name is needed. The rest is there when a booking asks for it, and only you can see it.</Type>
      )}
      <Field label="Name, as in the passport" value={draft.name} onChangeText={(name) => set({ name })} autoComplete="off" maxLength={60} />
      <Field label="Phone" value={draft.phone} onChangeText={(phone) => set({ phone })} keyboardType="phone-pad" maxLength={40} />
      <Field
        label="Email"
        value={draft.email}
        onChangeText={(email) => set({ email })}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <DateField label="Date of birth" value={draft.birthDate} onChange={(birthDate) => set({ birthDate })} openAt="1990-01-01" optional years />
      <CountryField label="Nationality" value={draft.nationality} onChange={(nationality) => set({ nationality })} />
      <Field
        label="Passport number"
        value={draft.passportNumber}
        onChangeText={(passportNumber) => set({ passportNumber })}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={30}
      />
      <DateField label="Passport valid until" value={draft.passportExpiry} onChange={(passportExpiry) => set({ passportExpiry })} optional years />
      <Expired date={draft.passportExpiry} />
      <Field
        label="Frequent flyer number"
        value={draft.frequentFlyer}
        onChangeText={(frequentFlyer) => set({ frequentFlyer })}
        autoCapitalize="characters"
        maxLength={80}
      />
      <Field
        label="Notes"
        value={draft.notes}
        onChangeText={(notes) => set({ notes })}
        placeholder="Visa, meals, allergies"
        multiline
        maxLength={1000}
      />
      <ErrorNote message={save.error} />
      <Button
        label="Save"
        busy={save.busy}
        onPress={async () => {
          if (await save.run()) goBack();
        }}
      />
      {person && !isMe && <Remove person={person} />}
    </FormScreen>
  );
}

const Expired = ({ date }: { date: string | null }) =>
  date && date < today() ? <ErrorNote message="This passport has expired." /> : null;

/** Someone who keeps their own details, so they can only be read. */
function Connected({ person }: { person: Person }) {
  const rows = [
    ['Phone', person.phone],
    ['Email', person.email],
    ['Date of birth', person.birthDate && formatDate(person.birthDate)],
    ['Nationality', person.nationality && countryName(person.nationality)],
    ['Passport number', person.passportNumber],
    ['Passport valid until', person.passportExpiry && formatDate(person.passportExpiry)],
    ['Frequent flyer number', person.frequentFlyer],
    ['Notes', person.notes],
  ];
  return (
    <FormScreen title={person.name}>
      <Type tint={color.muted}>{person.name} keeps these details up to date.</Type>
      <View style={styles.card}>
        {rows.map(([label, value]) => (
          <View key={label}>
            <Type as="small" tint={color.muted}>
              {label}
            </Type>
            <Type as="strong" selectable>
              {value || 'Not filled in'}
            </Type>
          </View>
        ))}
      </View>
      <Expired date={person.passportExpiry} />
      <Remove person={person} />
    </FormScreen>
  );
}

function Remove({ person }: { person: Person }) {
  const remove = useAction(() => api('DELETE', `/people/${person.id}`));
  return (
    <>
      <Button
        label="Remove from my passengers"
        kind="danger"
        busy={remove.busy}
        onPress={() =>
          confirm(`Remove ${person.name}?`, 'They stay on the trips you already added them to.', 'Remove', async () => {
            if (await remove.run()) goBack();
          })
        }
      />
      <ErrorNote message={remove.error} />
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14, padding: 16, borderRadius: 8, backgroundColor: color.card },
});
