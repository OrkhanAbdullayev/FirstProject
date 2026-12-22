import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Button, Empty, ErrorNote, Icon, IconButton, Type } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { useAction } from '@/lib/queries';
import type { Place, Trip } from '@/lib/types';
import { color } from '@/theme';

export function PlacesTab({ trip, canEdit }: { trip: Trip; canEdit: boolean }) {
  const visited = trip.places.filter((p) => p.visited).length;
  return (
    <>
      {trip.places.length === 0 ? (
        <Empty
          icon="map-marker-star-outline"
          title="No places yet"
          hint={canEdit ? 'Save what you must see. You can pick a day for it now or later.' : 'Places added to this trip will show here.'}
        />
      ) : (
        <Type as="heading">
          {visited} of {trip.places.length} visited
        </Type>
      )}
      {trip.places.map((place) => (
        <PlaceRow key={place.id} place={place} tripId={trip.id} canEdit={canEdit} showDay />
      ))}
      {canEdit && (
        <Button
          label="Add place"
          icon="plus"
          onPress={() => router.push({ pathname: '/trip/[id]/place', params: { id: trip.id } })}
        />
      )}
    </>
  );
}

export function PlaceRow({
  place,
  tripId,
  canEdit,
  showDay = false,
  time,
}: {
  place: Place;
  tripId: string;
  canEdit: boolean;
  showDay?: boolean;
  time?: string | null;
}) {
  const client = useQueryClient();
  const toggle = useAction(async () => {
    const { id, ...input } = place;
    const visited = !place.visited;
    await api('PUT', `/trips/${tripId}/places/${id}`, { ...input, visited });
    client.setQueryData<Trip>(['trip', tripId], (trip) =>
      trip && { ...trip, places: trip.places.map((p) => (p.id === id ? { ...p, visited } : p)) },
    );
  });
  const when = showDay && place.day ? [formatDate(place.day), place.time].filter(Boolean).join(', ') : null;
  const openMap = () =>
    void Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([place.name, place.address].filter(Boolean).join(', '))}`,
    );

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`Visited ${place.name}`}
          accessibilityState={{ checked: place.visited, disabled: !canEdit }}
          aria-checked={place.visited}
          disabled={!canEdit || toggle.busy}
          onPress={() => void toggle.run()}
          style={styles.check}>
          <Icon
            name={place.visited ? 'check-circle' : 'circle-outline'}
            size={26}
            tint={place.visited ? color.train : color.muted}
          />
        </Pressable>
        <Pressable
          accessibilityRole={canEdit ? 'button' : undefined}
          disabled={!canEdit}
          onPress={() => router.push({ pathname: '/trip/[id]/place', params: { id: tripId, itemId: place.id } })}
          style={styles.text}>
          <Type as="strong" tint={place.visited ? color.muted : color.ink}>
            {place.name}
          </Type>
          {when && <Type as="small">{when}</Type>}
          {place.address !== '' && (
            <Type as="small" tint={color.muted}>
              {place.address}
            </Type>
          )}
          {place.notes !== '' && (
            <Type as="small" tint={color.muted}>
              {place.notes}
            </Type>
          )}
        </Pressable>
        {time && <Type as="heading">{time}</Type>}
        <IconButton name="map-search-outline" label={`Open ${place.name} in maps`} onPress={openMap} />
      </View>
      <ErrorNote message={toggle.error} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 6, backgroundColor: color.card },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  check: { width: 48, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, paddingVertical: 12, paddingRight: 8 },
});
