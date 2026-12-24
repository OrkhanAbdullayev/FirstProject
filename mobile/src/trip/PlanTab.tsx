import { router } from 'expo-router';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { AvatarStack } from '@/components/Avatar';
import { Button, ErrorNote, Icon, Type } from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { parts, shortMonth, today, weekday } from '@/lib/dates';
import { arrange, buildPlan, canAdd, canChange, canEdit, dayRoutes, titleOf, withoutDay, type PlanDay, type PlanStop } from '@/lib/plan';
import { useAction } from '@/lib/queries';
import type { Trip } from '@/lib/types';
import { color } from '@/theme';
import { iconOf, MODES } from './labels';
import { ActivityRow, openItem, peopleOf, type TabProps } from './shared';

export function PlanTab({ trip, openMenu }: TabProps) {
  const editable = canEdit(trip);
  const waiting = withoutDay(trip.items);
  return (
    <>
      {editable && <FillPlan trip={trip} />}
      {buildPlan(trip).map((day) => (
        <Day key={day.date} day={day} trip={trip} onAdd={() => openMenu(day.date)} />
      ))}
      {waiting.length > 0 && (
        <View style={styles.waiting}>
          <Type as="heading">No day chosen yet</Type>
          {waiting.map((item) =>
            item.kind === 'activity' ? (
              <ActivityRow key={item.id} item={item} trip={trip} />
            ) : (
              <Pressable
                key={item.id}
                accessibilityRole={canChange(trip, item) ? 'button' : undefined}
                disabled={!canChange(trip, item)}
                onPress={() => openItem(trip, item)}
                style={styles.plain}>
                <Icon name={iconOf(item)} tint={color.muted} />
                <Type as="strong" style={styles.flex}>
                  {titleOf(item)}
                </Type>
              </Pressable>
            ),
          )}
        </View>
      )}
      {editable && (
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

/** Offers to give a day to the activities that have none. */
function FillPlan({ trip }: { trip: Trip }) {
  const { placed, left } = arrange(trip, today());
  const fill = useAction(() => api('POST', `/trips/${trip.id}/schedule`, { items: placed }));
  if (placed.length === 0) return <ErrorNote message={fill.error} />;
  const count = placed.length === 1 ? '1 activity' : `${placed.length} activities`;
  return (
    <>
      <Button
        label={`Plan ${count} for me`}
        icon="calendar-check"
        kind="sign"
        busy={fill.busy}
        onPress={() =>
          confirm(
            `Plan ${count}?`,
            `Each gets a day and time around your transport and what is already planned. You can change them later.${
              left > 0 ? ` There is no room for ${left} more.` : ''
            }`,
            'Plan',
            () => void fill.run(),
            false,
          )
        }
      />
      <ErrorNote message={fill.error} />
    </>
  );
}

function Day({ day, trip, onAdd }: { trip: Trip; day: PlanDay; onAdd: () => void }) {
  const isToday = day.date === today();
  const routes = dayRoutes(trip, day);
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
          {canAdd(trip) && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Add to ${weekday(day.date)} ${parts(day.date).day}`}
              onPress={onAdd}
              style={({ pressed }) => [styles.add, pressed && { opacity: 0.6 }]}>
              <Icon name="plus" size={18} />
              <Type as="small">Add</Type>
            </Pressable>
          )}
        </View>
        {day.stops.length === 0 && <Type tint={color.muted}>Nothing planned</Type>}
        {day.stops.map((stop) =>
          stop.kind === 'activity' ? (
            <ActivityRow key={stop.item.id} item={stop.item} trip={trip} />
          ) : (
            <Leg key={stop.kind + stop.item.id} stop={stop} trip={trip} />
          ),
        )}
        {day.nights.map((stay) => (
          <View key={stay.id} style={styles.night}>
            <Icon name="weather-night" size={16} tint={color.muted} />
            <Type as="small" tint={color.muted}>
              Night at {stay.title}
            </Type>
          </View>
        ))}
        {routes.map((route, i) => (
          <Pressable
            key={i}
            accessibilityRole="link"
            accessibilityLabel={`Route from ${route.from} to ${route.to} in Google Maps`}
            onPress={() => void Linking.openURL(route.url)}
            style={({ pressed }) => [styles.route, pressed && { opacity: 0.6 }]}>
            <Icon name="directions" size={20} tint={color.plane} />
            <Type as="small" style={styles.flex} numberOfLines={2}>
              {route.from === route.to ? `Day trip from ${route.from}` : `${route.from} to ${route.to}`}
            </Type>
            <Icon name="open-in-new" size={16} tint={color.muted} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** A departure, arrival, check-in or check-out. */
function Leg({ stop, trip }: { trip: Trip; stop: Exclude<PlanStop, { kind: 'activity' }> }) {
  const { kind, time, item } = stop;
  const editable = canChange(trip, item);
  const ride = item.kind === 'transport' ? item : null;
  const title = {
    departure: titleOf(item),
    arrival: `Arrive in ${ride?.destination || 'the next place'}`,
    'check-in': `Check in at ${item.title}`,
    'check-out': `Check out of ${item.title}`,
  }[kind];
  const facts = kind === 'departure' && ride ? [ride.number, ride.seat && `Seat ${ride.seat}`].filter(Boolean).join(', ') : '';
  const sameDay = kind === 'departure' && item.endTime && (!item.endDate || item.endDate === item.date);
  const fill = ride ? MODES[ride.mode].tint : color.inkSoft;
  return (
    <Pressable
      accessibilityRole={editable ? 'button' : undefined}
      disabled={!editable}
      onPress={() => openItem(trip, item)}
      style={[styles.leg, { backgroundColor: fill }]}>
      <Icon name={iconOf(item)} tint="#FFFFFF" />
      <View style={styles.flex}>
        <Type as="strong" tint="#FFFFFF">
          {title}
        </Type>
        {facts !== '' && (
          <Type as="small" tint="#FFFFFF">
            {facts}
          </Type>
        )}
        <AvatarStack people={peopleOf(trip, item)} size={20} ring="#FFFFFF" tint="#FFFFFF" />
      </View>
      <Type as="heading" tint="#FFFFFF">
        {time}
        {sameDay ? `–${item.endTime}` : ''}
      </Type>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  day: { flexDirection: 'row', gap: 14 },
  date: { width: 48, alignItems: 'center', alignSelf: 'flex-start', paddingVertical: 6, borderRadius: 6 },
  dateToday: { backgroundColor: color.sign },
  dateNumber: { fontSize: 32, lineHeight: 36 },
  stops: { flex: 1, gap: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: color.line },
  dayHead: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 8 },
  leg: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 6 },
  route: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: color.line,
  },
  night: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  waiting: { gap: 10, marginVertical: 10 },
  plain: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, padding: 14, borderRadius: 6, backgroundColor: color.card },
});
