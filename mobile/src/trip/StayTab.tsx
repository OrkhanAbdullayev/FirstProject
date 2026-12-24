import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Empty, IconButton, Type } from '@/components/ui';
import { daysBetween, formatDate } from '@/lib/dates';
import { canAdd, canChange } from '@/lib/plan';
import type { Stay, Trip } from '@/lib/types';
import { color } from '@/theme';
import { ItemFacts, mapLink, openItem, peopleOf, type TabProps } from './shared';

export function StayTab({ trip }: TabProps) {
  const stays = trip.items.filter((i) => i.kind === 'stay');
  return (
    <>
      {stays.length === 0 && (
        <Empty
          icon="bed"
          title="No places to stay yet"
          hint={canAdd(trip) ? 'Add a hotel or apartment and choose who sleeps there.' : 'Hotels for this trip will show here.'}
        />
      )}
      {stays.map((stay) => (
        <Card key={stay.id} stay={stay} trip={trip} />
      ))}
    </>
  );
}

function Card({ stay, trip }: { trip: Trip; stay: Stay }) {
  const canEdit = canChange(trip, stay);
  const nights = stay.date && stay.endDate ? daysBetween(stay.date, stay.endDate) : 0;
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
        {peopleOf(trip, stay).map((guest) => (
          <View key={guest.id} style={styles.guest}>
            <Avatar person={guest} size={24} />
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
    paddingRight: 10,
    borderRadius: 12,
    backgroundColor: color.floor,
  },
});
