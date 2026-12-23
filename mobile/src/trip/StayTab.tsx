import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Button, Empty, Icon, IconButton, Type } from '@/components/ui';
import { daysBetween, formatDate } from '@/lib/dates';
import type { Stay } from '@/lib/types';
import { color } from '@/theme';
import { addItem, ItemFacts, mapLink, openItem, type RowProps, type TabProps } from './shared';

export function StayTab({ trip, canEdit }: TabProps) {
  const stays = trip.items.filter((i) => i.kind === 'stay');
  return (
    <>
      {stays.length === 0 && (
        <Empty
          icon="bed"
          title="No places to stay yet"
          hint={canEdit ? 'Add a hotel or apartment and choose who sleeps there.' : 'Hotels for this trip will show here.'}
        />
      )}
      {canEdit && <Button label="Add stay" icon="plus" onPress={() => addItem(trip, 'stay')} />}
      {stays.map((stay) => (
        <Card key={stay.id} stay={stay} trip={trip} canEdit={canEdit} />
      ))}
    </>
  );
}

function Card({ stay, trip, canEdit }: RowProps & { stay: Stay }) {
  const nights = stay.date && stay.endDate ? daysBetween(stay.date, stay.endDate) : 0;
  const guests = trip.passengers.filter((p) => stay.passengerIds.length === 0 || stay.passengerIds.includes(p.id));
  return (
    <Pressable
      accessibilityRole={canEdit ? 'button' : undefined}
      disabled={!canEdit}
      onPress={() => openItem(trip, stay)}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Type as="title">{stay.title}</Type>
          {stay.address !== '' && <Type tint={color.muted}>{stay.address}</Type>}
        </View>
        <IconButton name="map-search-outline" label={`Open ${stay.title} in maps`} onPress={() => void Linking.openURL(mapLink(stay))} />
      </View>
      <View style={styles.dates}>
        <End label="Check in" date={stay.date} time={stay.time} />
        <End label="Check out" date={stay.endDate} time={stay.endTime} />
        {nights > 0 && (
          <View>
            <Type as="small" tint={color.muted}>
              Nights
            </Type>
            <Type as="heading">{nights}</Type>
          </View>
        )}
      </View>
      <View style={styles.guests}>
        {guests.map((guest) => (
          <View key={guest.id} style={styles.guest}>
            <Icon name="account" size={16} />
            <Type as="small">{guest.name}</Type>
          </View>
        ))}
      </View>
      {(stay.bookingRef !== '' || stay.room !== '') && (
        <Type selectable>
          {[stay.room && `Room ${stay.room}`, stay.bookingRef && `Booking ${stay.bookingRef}`].filter(Boolean).join(', ')}
        </Type>
      )}
      <ItemFacts trip={trip} item={stay} />
      {stay.notes !== '' && <Type tint={color.muted}>{stay.notes}</Type>}
    </Pressable>
  );
}

const End = ({ label, date, time }: { label: string; date: string | null; time: string | null }) => (
  <View>
    <Type as="small" tint={color.muted}>
      {label}
    </Type>
    <Type as="heading">{date ? formatDate(date) : 'Not set'}</Type>
    {time && <Type as="small">{time}</Type>}
  </View>
);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: 16, gap: 12, borderRadius: 10, backgroundColor: color.card },
  head: { flexDirection: 'row' },
  dates: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24, rowGap: 10 },
  guests: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  guest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: color.floor,
  },
});
