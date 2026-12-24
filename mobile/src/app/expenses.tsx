import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton, Empty, Pending, SignHeader, Type } from '@/components/ui';
import { useExpenses, useTrips } from '@/lib/queries';
import type { Passenger } from '@/lib/types';
import { color } from '@/theme';
import { entriesOf, ExpenseList, totalsOf } from '@/trip/ExpenseList';
import { Filter } from '@/trip/TicketsTab';

/** The same person has a different passenger id on every trip. */
const identity = (p: Passenger) => p.userId ?? p.personId ?? p.id;

/** Expenses of every trip, by trip and by passenger. */
export default function Expenses() {
  const { data, error, refetch } = useExpenses();
  const { data: home } = useTrips();
  const { bottom } = useSafeAreaInsets();
  const [tripId, setTripId] = useState('all');
  const [person, setPerson] = useState('all');

  const all = (data ?? []).map((trip) => ({ ...trip, role: home?.trips.find((t) => t.id === trip.id)?.role }));
  const trips = all.filter((t) => tripId === 'all' || t.id === tripId);
  const people = [...new Map(trips.flatMap((t) => t.passengers).map((p) => [identity(p), p]))];
  const chosen = people.some(([id]) => id === person) ? person : 'all';
  const entries = entriesOf(trips, chosen === 'all' ? undefined : (p) => identity(p) === chosen);

  return (
    <View style={styles.screen}>
      <SignHeader left={<BackButton />}>
        <Type as="title">Expense history</Type>
        <Type as="strong">Total {totalsOf(entries)}</Type>
      </SignHeader>
      <ScrollView
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void refetch()} />}
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 32 }]}>
        {!data ? (
          <Pending error={error?.message ?? null} onRetry={() => void refetch()} />
        ) : (
          <>
            {all.length > 1 && (
              <Filter
                options={[{ value: 'all', label: 'All trips' }, ...all.map((t) => ({ value: t.id, label: t.name }))]}
                value={tripId}
                onChange={setTripId}
              />
            )}
            {people.length > 1 && (
              <Filter
                options={[{ value: 'all', label: 'Everyone' }, ...people.map(([id, p]) => ({ value: id, label: p.name, person: p }))]}
                value={chosen}
                onChange={setPerson}
              />
            )}
            {entries.length === 0 && <Empty icon="cash" title="No expenses" hint="What you spend on your trips is listed here." />}
            <ExpenseList entries={entries} showTrip />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.floor },
  content: { padding: 16, gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
});
