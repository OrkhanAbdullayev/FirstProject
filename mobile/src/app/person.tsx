import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { DateField } from '@/components/DateField';
import { CountryField } from '@/components/Search';
import { Button, ErrorNote, Field, FormScreen, goBack, IconButton, Pending, Type } from '@/components/ui';
import { api, messageOf } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { formatDate, today } from '@/lib/dates';
import { pickAvatar, uploadAvatar } from '@/lib/files';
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
  const [photo, setPhoto] = useState<string | null>(null);
  const [noPhoto, setNoPhoto] = useState(false);
  const set = (patch: Partial<PersonInput>) => setDraft((d) => ({ ...d, ...patch }));
  // Remembered when the photo fails to upload, so that trying again does not add a second person.
  const saved = useRef(person?.id);
  const save = useAction(async () => {
    if (isMe) {
      await api('PUT', '/me', draft);
      if (user && draft.name.trim() !== user.name) await rename(draft.name.trim());
    } else if (saved.current) {
      await api('PUT', `/people/${saved.current}`, draft);
    } else {
      const { id } = await api<{ id: string }>('POST', '/people', draft);
      saved.current = id;
      if (tripId) await api('POST', `/trips/${tripId}/passengers`, { personId: id });
    }
    if (photo) await uploadAvatar(saved.current!, photo);
    else if (noPhoto) await api('DELETE', `/people/${saved.current}/avatar`);
  });

  return (
    <FormScreen
      title={isMe ? 'My travel details' : person ? 'Passenger' : 'New passenger'}
      footer={
        <>
          <ErrorNote message={save.error} />
          <Button
            label="Save"
            busy={save.busy}
            onPress={async () => {
              if (await save.run()) goBack();
            }}
          />
        </>
      }>
      {!isMe && !person && (
        <Type tint={color.muted}>Only the name is needed. The rest is there when a booking asks for it, and only you can see it.</Type>
      )}
      <PhotoField
        person={{ name: draft.name, avatar: noPhoto ? null : (person?.avatar ?? null) }}
        uri={photo}
        onChange={(uri) => {
          setPhoto(uri);
          setNoPhoto(uri === null);
        }}
      />
      <Field required label="Name, as in the passport" value={draft.name} onChangeText={(name) => set({ name })} autoComplete="off" maxLength={60} />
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
      {person && !isMe && <Remove person={person} />}
    </FormScreen>
  );
}

function PhotoField({
  person,
  uri,
  onChange,
}: {
  person: { name: string; avatar: string | null };
  uri: string | null;
  onChange: (uri: string | null) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const has = uri !== null || person.avatar !== null;
  async function pick() {
    setError(null);
    try {
      const chosen = await pickAvatar();
      if (chosen) onChange(chosen);
    } catch (e) {
      setError(messageOf(e));
    }
  }
  return (
    <>
      <View style={styles.photo}>
        <Avatar person={person} uri={uri} size={76} />
        <View style={styles.photoButtons}>
          <Button label={has ? 'Change photo' : 'Add photo'} icon="camera-outline" kind="plain" onPress={() => void pick()} />
          {has && <IconButton name="delete-outline" label="Remove photo" onPress={() => onChange(null)} />}
        </View>
      </View>
      <ErrorNote message={error} />
    </>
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
  photo: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  photoButtons: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  card: { gap: 14, padding: 16, borderRadius: 8, backgroundColor: color.card },
});
