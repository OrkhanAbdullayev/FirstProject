import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { BackButton, Button, Empty, Pending, SignHeader } from '@/components/ui';
import { today } from '@/lib/dates';
import { tripToAddTo } from '@/lib/plan';
import { useTrips } from '@/lib/queries';
import type { Kind } from '@/lib/types';
import { color } from '@/theme';

const KINDS: Kind[] = ['transport', 'stay', 'activity', 'expense'];

/** Where the home screen widget leads: picks the current trip and opens the form. */
export default function Add() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const { data, error, refetch } = useTrips();
  const trip = data && tripToAddTo(data.trips, today());
  if (trip) {
    const known = KINDS.find((k) => k === kind);
    if (known) return <Redirect href={{ pathname: '/trip/[id]/item', params: { id: trip.id, kind: known } }} />;
    return <Redirect href={{ pathname: '/trip/[id]', params: { id: trip.id, add: '1' } }} />;
  }
  return (
    <View style={styles.screen}>
      <SignHeader left={<BackButton />} />
      {data ? (
        <Empty icon="sign-direction" title="No trip to add to" hint="Start a trip first, or ask for permission to add to a friend's trip.">
          <Button label="New trip" icon="plus" onPress={() => router.replace('/trip/new')} />
        </Empty>
      ) : (
        <Pending error={error?.message ?? null} onRetry={() => void refetch()} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: color.floor } });
