import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { GeoSearch } from '@/components/Search';
import { BackButton, Button, ErrorNote, Field, IconButton, LinkRow, SignHeader, Type } from '@/components/ui';
import { WorldMap } from '@/components/WorldMap';
import { api, messageOf } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { daysBetween, today } from '@/lib/dates';
import { countryName, flag, placesVisited } from '@/lib/geo';
import { useAction, usePeople, useTrips, useVisits } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { color } from '@/theme';

export default function Profile() {
  const { user, signOut } = useSession();
  const { data: people } = usePeople();
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <SignHeader left={<BackButton />}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change your photo and details"
          onPress={() => router.push({ pathname: '/person', params: { id: 'me' } })}
          style={styles.me}>
          <Avatar person={people?.me ?? { name: user?.name ?? '', avatar: null }} size={60} />
          <View style={styles.flex}>
            <Type as="title">{user?.name}</Type>
            <Type>{user?.email}</Type>
          </View>
        </Pressable>
      </SignHeader>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 32 }]}>
        <Travels />
        <LinkRow
          icon="card-account-details-outline"
          label="My travel details"
          hint="Photo, phone, passport and what bookings ask for"
          onPress={() => router.push({ pathname: '/person', params: { id: 'me' } })}
        />
        <LinkRow
          icon="account-group"
          label="My passengers"
          hint="People you travel with"
          onPress={() => router.push('/people')}
        />
        <LinkRow icon="history" label="Expense history" hint="All trips, by trip or by passenger" onPress={() => router.push('/expenses')} />
        <Button label="Sign out" icon="logout" onPress={() => void signOut()} />
        <DeleteAccount />
      </ScrollView>
    </View>
  );
}

function Travels() {
  const { data: home } = useTrips();
  const { data: visits = [] } = useVisits();
  const [adding, setAdding] = useState(false);
  const add = useAction((place: object) => api('POST', '/visits', place));
  const remove = useAction((id: string) => api('DELETE', `/visits/${id}`));

  const now = today();
  const trips = (home?.trips ?? []).filter((t) => t.startDate <= now);
  const visited = placesVisited(trips, visits, now);
  const days = trips.reduce((sum, t) => sum + daysBetween(t.startDate, t.endDate < now ? t.endDate : now) + 1, 0);
  const stats = [
    ['Countries', visited.length],
    ['Cities', visited.reduce((sum, c) => sum + c.cities.length, 0)],
    ['Trips', trips.length],
    ['Days away', days],
  ] as const;

  return (
    <>
      <View style={styles.panel}>
        <View style={styles.stats}>
          {stats.map(([label, value]) => (
            <View key={label} style={styles.stat}>
              <Type as="title" tint={color.sign}>
                {value}
              </Type>
              <Type as="small" tint="#FFFFFF">
                {label}
              </Type>
            </View>
          ))}
        </View>
        <WorldMap visited={visited} />
        <Type as="small" tint={color.onInkMuted}>
          Trips are added on the day they start.
        </Type>
      </View>
      {visited.length > 0 && (
        <View style={styles.card}>
          {visited.map((country) => (
            <View key={country.code} style={styles.country}>
              <Type as="heading">
                {flag(country.code)} {countryName(country.code)}
              </Type>
              {country.cities.map((city) => (
                <View key={city.name} style={styles.city}>
                  <Type style={styles.flex}>{city.name}</Type>
                  {city.visitId && (
                    <IconButton
                      name="close"
                      label={`Remove ${city.name}`}
                      tint={color.muted}
                      onPress={() => void remove.run(city.visitId!)}
                    />
                  )}
                </View>
              ))}
            </View>
          ))}
        </View>
      )}
      <Button label="Add a city you have been to" icon="map-marker-plus" kind="plain" busy={add.busy} onPress={() => setAdding(true)} />
      <ErrorNote message={add.error ?? remove.error} />
      {adding && (
        <GeoSearch
          title="Where have you been?"
          allowTyped={false}
          onClose={() => setAdding(false)}
          onPick={({ name, country, lat, lng }) => void add.run({ name, country, lat, lng })}
        />
      )}
    </>
  );
}

function DeleteAccount() {
  const { signOut } = useSession();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/me/delete', { password });
      await signOut();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  if (!open) return <Button label="Delete account" kind="danger" onPress={() => setOpen(true)} />;
  return (
    <View style={styles.card}>
      <Type as="heading">Delete account</Type>
      <Type tint={color.muted}>
        This deletes your account and every trip you own, for you and for the friends on them. It cannot be undone.
      </Type>
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
      />
      <ErrorNote message={error} />
      <Button
        label="Delete my account"
        kind="danger"
        busy={busy}
        onPress={() => confirm('Delete your account?', 'Your trips will be gone for everyone.', 'Delete', () => void remove())}
      />
      <Button label="Keep my account" kind="plain" onPress={() => setOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: color.floor },
  content: { padding: 16, gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
  me: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  panel: { padding: 16, gap: 14, borderRadius: 10, backgroundColor: color.ink },
  stats: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { alignItems: 'center', minWidth: 64 },
  card: { gap: 14, padding: 16, borderRadius: 8, backgroundColor: color.card },
  country: { gap: 2 },
  city: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
});
