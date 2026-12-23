import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Empty, Icon, Type } from '@/components/ui';
import { formatDate } from '@/lib/dates';
import type { Transport } from '@/lib/types';
import { color } from '@/theme';
import { CAR_USES, MODES, ROUTES } from './labels';
import { addItem, ItemFacts, openItem, whoTakesPart, type RowProps, type TabProps } from './shared';

export function TransportTab({ trip, canEdit }: TabProps) {
  const items = trip.items.filter((i) => i.kind === 'transport');
  return (
    <>
      {items.length === 0 && (
        <Empty
          icon="train-car"
          title="No transport yet"
          hint={canEdit ? 'Add a plane, train, bus, ferry or car. It shows up in the plan and the expenses too.' : 'Transport for this trip will show here.'}
        />
      )}
      {canEdit && <Button label="Add transport" icon="plus" onPress={() => addItem(trip, 'transport')} />}
      {items.map((item) => (
        <Card key={item.id} item={item} trip={trip} canEdit={canEdit} />
      ))}
    </>
  );
}

function Card({ item, trip, canEdit }: RowProps & { item: Transport }) {
  const mode = MODES[item.mode];
  const who = whoTakesPart(trip, item);
  const details = [
    ['Number', item.number],
    ['Seat', item.seat],
    ['Booking', item.bookingRef],
  ].filter(([, value]) => value);
  const heading = [item.carrier || mode.label, item.mode === 'car' && item.carUse && CAR_USES[item.carUse].toLowerCase()];
  const hasRoute = item.origin !== '' && item.destination !== '';
  return (
    <Pressable
      accessibilityRole={canEdit ? 'button' : undefined}
      disabled={!canEdit}
      onPress={() => openItem(trip, item)}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      <View style={[styles.band, { backgroundColor: mode.tint }]}>
        <Icon name={mode.icon} size={20} tint="#FFFFFF" />
        <Type as="strong" tint="#FFFFFF" style={styles.flex} numberOfLines={1}>
          {heading.filter(Boolean).join(', ')}
        </Type>
        <Type as="strong" tint="#FFFFFF">
          {item.date ? formatDate(item.date) : 'No date yet'}
        </Type>
      </View>
      {hasRoute ? (
        <View style={styles.route}>
          <End time={item.time} place={item.origin} />
          <View style={styles.middle}>
            <Icon name="arrow-right" size={24} tint={mode.tint} />
            {item.route !== 'direct' && (
              <Type as="small" tint={color.muted}>
                {ROUTES[item.route].label}
              </Type>
            )}
          </View>
          <End
            time={item.endTime}
            place={item.destination}
            date={item.endDate && item.endDate !== item.date ? formatDate(item.endDate) : null}
          />
        </View>
      ) : (
        <View style={styles.stub}>
          <Type as="heading">{item.title}</Type>
          {canEdit && <Type tint={color.muted}>Added as an expense. Tap to fill in the route and times.</Type>}
        </View>
      )}
      {item.stops.map((stop, i) => (
        <View key={i} style={styles.stop}>
          <Icon name="circle-small" size={22} tint={mode.tint} />
          <Type as="small" style={styles.flex}>
            {[stop.place, stop.number].filter(Boolean).join(', ')}
          </Type>
          <Type as="small">{[stop.arrives, stop.departs].filter(Boolean).join('–')}</Type>
        </View>
      ))}
      <View style={styles.tear}>
        <View style={[styles.notch, { left: -9 }]} />
        <View style={styles.dashes} />
        <View style={[styles.notch, { right: -9 }]} />
      </View>
      <View style={styles.stub}>
        {details.length > 0 && (
          <View style={styles.details}>
            {details.map(([label, value]) => (
              <View key={label}>
                <Type as="small" tint={color.muted}>
                  {label}
                </Type>
                <Type as="heading" selectable>
                  {value}
                </Type>
              </View>
            ))}
          </View>
        )}
        <View style={styles.people}>
          <Icon name="account" size={18} tint={color.muted} />
          <Type as="small" tint={color.muted} style={styles.flex}>
            {who ?? 'Everyone'}
          </Type>
        </View>
        <ItemFacts trip={trip} item={item} />
        {item.notes !== '' && <Type tint={color.muted}>{item.notes}</Type>}
      </View>
    </Pressable>
  );
}

function End({ time, place, date }: { time: string | null; place: string; date?: string | null }) {
  return (
    <View style={styles.flex}>
      {time && (
        <Type as="title" style={styles.time}>
          {time}
        </Type>
      )}
      <Type as="strong">{place}</Type>
      {date && (
        <Type as="small" tint={color.muted}>
          {date}
        </Type>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderRadius: 10, backgroundColor: color.card, overflow: 'hidden' },
  band: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  route: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  middle: { alignItems: 'center' },
  time: { fontSize: 36, lineHeight: 42 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16 },
  tear: { height: 18, justifyContent: 'center' },
  dashes: { borderTopWidth: 1, borderStyle: 'dashed', borderColor: '#A9B0BC', marginHorizontal: 16 },
  notch: { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: color.floor },
  stub: { padding: 16, paddingTop: 8, gap: 10 },
  details: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 28, rowGap: 10 },
  people: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
