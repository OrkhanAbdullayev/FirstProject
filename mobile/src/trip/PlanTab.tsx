import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Icon, IconButton, Type } from '@/components/ui';
import { parts, shortMonth, today, weekday } from '@/lib/dates';
import { buildPlan, type PlanDay, type Stop } from '@/lib/plan';
import type { Trip } from '@/lib/types';
import { color } from '@/theme';
import { MODES } from './labels';
import { PlaceRow } from './PlacesTab';

export function PlanTab({ trip, canEdit }: { trip: Trip; canEdit: boolean }) {
  const unplanned = trip.places.filter((p) => !p.day);
  return (
    <>
      {buildPlan(trip).map((day) => (
        <Day key={day.date} day={day} trip={trip} canEdit={canEdit} />
      ))}
      {unplanned.length > 0 && (
        <View style={styles.unplanned}>
          <Type as="heading">Places without a day</Type>
          {unplanned.map((place) => (
            <PlaceRow key={place.id} place={place} tripId={trip.id} canEdit={canEdit} />
          ))}
        </View>
      )}
      {canEdit && (
        <Button
          label="Edit trip details"
          kind="plain"
          icon="pencil"
          onPress={() => router.push({ pathname: '/trip/[id]/edit', params: { id: trip.id } })}
        />
      )}
    </>
  );
}

function Day({ day, trip, canEdit }: { day: PlanDay; trip: Trip; canEdit: boolean }) {
  const isToday = day.date === today();
  return (
    <View style={styles.day}>
      <View style={[styles.date, isToday && styles.dateToday]}>
        <Type as="title" style={styles.dateNumber}>
          {parts(day.date).day}
        </Type>
        <Type as="small">{shortMonth(day.date)}</Type>
      </View>
      <View style={styles.stops}>
        <View style={styles.dayHead}>
          <Type as="heading" style={styles.flex}>
            {weekday(day.date)}
            <Type as="small" tint={color.muted}>
              {'  '}
              {day.number ? `Day ${day.number}` : 'Outside the trip dates'}
              {isToday ? ', today' : ''}
            </Type>
          </Type>
          {canEdit && (
            <IconButton
              name="map-marker-plus-outline"
              label={`Add a place on ${weekday(day.date)} ${parts(day.date).day}`}
              onPress={() => router.push({ pathname: '/trip/[id]/place', params: { id: trip.id, day: day.date } })}
            />
          )}
        </View>
        {day.stops.length === 0 && <Type tint={color.muted}>Nothing planned</Type>}
        {day.stops.map((stop) =>
          stop.kind === 'place' ? (
            <PlaceRow key={stop.place.id} place={stop.place} tripId={trip.id} canEdit={canEdit} time={stop.time} />
          ) : (
            <Ride key={stop.kind + stop.ticket.id} stop={stop} tripId={trip.id} canEdit={canEdit} />
          ),
        )}
      </View>
    </View>
  );
}

function Ride({
  stop,
  tripId,
  canEdit,
}: {
  stop: Extract<Stop, { kind: 'departure' | 'arrival' }>;
  tripId: string;
  canEdit: boolean;
}) {
  const { ticket, kind, time } = stop;
  const mode = MODES[ticket.mode];
  const arrivesToday = kind === 'departure' && ticket.arrivesAt?.slice(0, 10) === ticket.departsAt.slice(0, 10);
  return (
    <Pressable
      accessibilityRole={canEdit ? 'button' : undefined}
      disabled={!canEdit}
      onPress={() => router.push({ pathname: '/trip/[id]/ticket', params: { id: tripId, itemId: ticket.id } })}
      style={[styles.ride, { backgroundColor: mode.tint }]}>
      <Icon name={mode.icon} size={22} tint="#FFFFFF" />
      <View style={styles.flex}>
        <Type as="strong" tint="#FFFFFF">
          {kind === 'departure' ? `${ticket.origin} to ${ticket.destination}` : `Arrive in ${ticket.destination}`}
        </Type>
        {kind === 'departure' && (ticket.number || ticket.seat) ? (
          <Type as="small" tint="#FFFFFF">
            {[ticket.number, ticket.seat && `Seat ${ticket.seat}`].filter(Boolean).join(', ')}
          </Type>
        ) : null}
      </View>
      <Type as="heading" tint="#FFFFFF">
        {time}
        {arrivesToday ? `–${ticket.arrivesAt!.slice(11)}` : ''}
      </Type>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  day: { flexDirection: 'row', gap: 14 },
  date: { width: 48, alignItems: 'center', alignSelf: 'flex-start', paddingVertical: 6, borderRadius: 6 },
  dateToday: { backgroundColor: color.sign },
  dateNumber: { fontSize: 32, lineHeight: 34 },
  stops: { flex: 1, gap: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: color.line },
  dayHead: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  ride: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 6 },
  unplanned: { gap: 10, marginVertical: 10 },
});
