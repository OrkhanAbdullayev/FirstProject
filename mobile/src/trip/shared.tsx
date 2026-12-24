import { router } from 'expo-router';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { AvatarStack } from '@/components/Avatar';
import { Sheet, SheetRow } from '@/components/Sheet';
import { ErrorNote, Icon, IconButton, Type, type IconName } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { canChange, costOf } from '@/lib/plan';
import { useAction } from '@/lib/queries';
import type { Activity, ActivityType, Item, Kind, Trip } from '@/lib/types';
import { color } from '@/theme';
import { ACTIVITIES } from './labels';

export interface TabProps {
  trip: Trip;
  /** Asks what to add, to a given day if there is one. */
  openMenu: (day?: string) => void;
}

export const openItem = (trip: { id: string }, item: Item) =>
  router.push({ pathname: '/trip/[id]/item', params: { id: trip.id, itemId: item.id } });

export const addItem = (trip: { id: string }, kind: Kind, more: { type?: ActivityType; day?: string } = {}) =>
  router.push({ pathname: '/trip/[id]/item', params: { id: trip.id, kind, ...more } });

/** Who takes part. Nobody chosen means everyone. */
export const peopleOf = (trip: Trip, item: Item) =>
  item.passengerIds.length === 0 ? trip.passengers : trip.passengers.filter((p) => item.passengerIds.includes(p.id));

/** Who takes part, the cost and the number of files in one line. */
export function ItemFacts({ trip, item }: { trip: Trip; item: Item }) {
  const cost = costOf(item);
  return (
    <View style={styles.facts}>
      <AvatarStack people={peopleOf(trip, item)} />
      {item.files.length > 0 && (
        <View style={styles.fact} accessible accessibilityLabel={`${item.files.length} files`}>
          <Icon name="paperclip" size={16} tint={color.muted} />
          <Type as="small" tint={color.muted}>
            {item.files.length}
          </Type>
        </View>
      )}
      <View style={styles.flex} />
      {cost > 0 && <Type as="strong">{formatMoney(cost, trip.currency)}</Type>}
    </View>
  );
}

/** The link someone added, or a search for the name and address. */
export const mapLink = (item: Item) =>
  item.link ||
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([item.title, item.address].filter(Boolean).join(', '))}`;

export function ActivityRow({ trip, item, showDay = false }: { trip: Trip; item: Activity; showDay?: boolean }) {
  const canEdit = canChange(trip, item);
  const toggle = useAction(() => api('PUT', `/trips/${trip.id}/items/${item.id}/done`, { done: !item.done }));
  // Show the new state right away; it is undone if the server refuses.
  const done = toggle.busy ? !item.done : item.done;
  const when = showDay && item.date ? [formatDate(item.date), item.time].filter(Boolean).join(', ') : null;
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`Done: ${item.title}`}
          accessibilityState={{ checked: done, disabled: !canEdit }}
          aria-checked={done}
          disabled={!canEdit || toggle.busy}
          onPress={() => void toggle.run()}
          style={styles.check}>
          <Icon name={done ? 'check-circle' : 'circle-outline'} size={26} tint={done ? color.train : color.muted} />
        </Pressable>
        <Pressable
          accessibilityRole={canEdit ? 'button' : undefined}
          disabled={!canEdit}
          onPress={() => openItem(trip, item)}
          style={styles.text}>
          <View style={styles.name}>
            <Icon name={ACTIVITIES[item.type].icon} size={18} tint={color.muted} />
            <Type as="strong" tint={done ? color.muted : color.ink} style={styles.flex}>
              {item.title}
            </Type>
          </View>
          {when && <Type as="small">{when}</Type>}
          {[item.address, item.notes].filter(Boolean).map((line) => (
            <Type key={line} as="small" tint={color.muted}>
              {line}
            </Type>
          ))}
          <ItemFacts trip={trip} item={item} />
        </Pressable>
        {!showDay && item.time && <Type as="heading">{item.time}</Type>}
        <IconButton
          name={item.link ? 'link-variant' : 'map-search-outline'}
          label={item.link ? `Open the link of ${item.title}` : `Open ${item.title} in maps`}
          onPress={() => void Linking.openURL(mapLink(item))}
        />
      </View>
      <ErrorNote message={toggle.error} />
    </View>
  );
}

const ADD: { label: string; hint: string; icon: IconName; kind: Kind; type?: ActivityType }[] = [
  { label: 'Transport', hint: 'Plane, train, bus, ferry or car', icon: 'airplane', kind: 'transport' },
  { label: 'Stay', hint: 'Hotel, apartment or friends', icon: 'bed', kind: 'stay' },
  { label: 'Attraction', hint: 'Sight, museum, tour or event', icon: 'map-marker-star', kind: 'activity' },
  { label: 'Meal', hint: 'Restaurant or café', icon: 'silverware-fork-knife', kind: 'activity', type: 'meal' },
  { label: 'Expense', hint: 'Anything else you paid for', icon: 'cash', kind: 'expense' },
];

/** Asks what to add, then opens the form for it. */
export function AddMenu({ trip, title, day, onClose }: { trip: { id: string }; title?: string; day?: string; onClose: () => void }) {
  return (
    <Sheet title={title ?? (day ? `Add to ${formatDate(day)}` : 'What do you want to add?')} onClose={onClose}>
      {ADD.map(({ label, hint, icon, kind, type }) => (
        <SheetRow
          key={label}
          icon={icon}
          label={label}
          hint={hint}
          onPress={() => {
            onClose();
            addItem(trip, kind, { type, day });
          }}
        />
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  facts: { flexDirection: 'row', gap: 14, alignItems: 'center', marginTop: 6 },
  fact: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  card: { borderRadius: 6, backgroundColor: color.card },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  check: { width: 48, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, paddingVertical: 12, paddingRight: 8 },
  name: { flexDirection: 'row', gap: 6, alignItems: 'center' },
});
