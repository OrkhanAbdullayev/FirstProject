import { router } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ErrorNote, Icon, IconButton, Type, type IconName } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { costOf } from '@/lib/plan';
import { useAction } from '@/lib/queries';
import type { Activity, ActivityType, Item, Kind, Trip } from '@/lib/types';
import { color } from '@/theme';
import { ACTIVITIES } from './labels';

export interface TabProps {
  trip: Trip;
  canEdit: boolean;
  /** Asks what to add, to a given day if there is one. */
  openMenu: (day?: string) => void;
}

export type RowProps = Omit<TabProps, 'openMenu'>;

export const openItem = (trip: Trip, item: Item) =>
  router.push({ pathname: '/trip/[id]/item', params: { id: trip.id, itemId: item.id } });

export const addItem = (trip: Trip, kind: Kind, more: { type?: ActivityType; day?: string } = {}) =>
  router.push({ pathname: '/trip/[id]/item', params: { id: trip.id, kind, ...more } });

/** Names of who takes part, or nothing when it is everyone or no one was chosen. */
export function whoTakesPart(trip: Trip, item: Item) {
  const names = trip.passengers.filter((p) => item.passengerIds.includes(p.id)).map((p) => p.name);
  return names.length === trip.passengers.length ? null : names.join(', ') || null;
}

/** Cost and number of files in one line. */
export function ItemFacts({ trip, item }: { trip: Trip; item: Item }) {
  const cost = costOf(item);
  if (cost === 0 && item.files.length === 0) return null;
  return (
    <View style={styles.facts}>
      {cost > 0 && <Type as="strong">{formatMoney(cost, trip.currency)}</Type>}
      {item.files.length > 0 && (
        <View style={styles.fact}>
          <Icon name="paperclip" size={16} tint={color.muted} />
          <Type as="small" tint={color.muted}>
            {item.files.length === 1 ? '1 file' : `${item.files.length} files`}
          </Type>
        </View>
      )}
    </View>
  );
}

export const mapLink = (item: Item) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([item.title, item.address].filter(Boolean).join(', '))}`;

export function ActivityRow({ trip, item, canEdit, showDay = false }: RowProps & { item: Activity; showDay?: boolean }) {
  const toggle = useAction(() => api('PUT', `/trips/${trip.id}/items/${item.id}/done`, { done: !item.done }));
  // Show the new state right away; it is undone if the server refuses.
  const done = toggle.busy ? !item.done : item.done;
  const when = showDay && item.date ? [formatDate(item.date), item.time].filter(Boolean).join(', ') : null;
  const who = whoTakesPart(trip, item);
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
          {[item.address, who, item.notes].filter(Boolean).map((line) => (
            <Type key={line} as="small" tint={color.muted}>
              {line}
            </Type>
          ))}
          <ItemFacts trip={trip} item={item} />
        </Pressable>
        {!showDay && item.time && <Type as="heading">{item.time}</Type>}
        <IconButton
          name="map-search-outline"
          label={`Open ${item.title} in maps`}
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
  { label: 'Attraction', hint: 'Places, museums, tours, events', icon: 'map-marker-star', kind: 'activity', type: 'sight' },
  { label: 'Meal', hint: 'Restaurant or café', icon: 'silverware-fork-knife', kind: 'activity', type: 'meal' },
  { label: 'Expense', hint: 'Anything else you paid for', icon: 'cash', kind: 'expense' },
];

/**
 * Asks what to add, then opens the form for it. Drawn over the trip screen
 * instead of in a Modal, because iOS can refuse to open the form while a
 * Modal is still closing.
 */
export function AddMenu({ trip, day, onClose }: { trip: Trip; day?: string; onClose: () => void }) {
  const { bottom } = useSafeAreaInsets();
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);
  return (
    <View style={[StyleSheet.absoluteFill, styles.backdrop]} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close menu" />
      <View style={[styles.sheet, { paddingBottom: bottom + 12 }]}>
        <Type as="title" style={styles.sheetTitle}>
          {day ? `Add to ${formatDate(day)}` : 'What do you want to add?'}
        </Type>
        {ADD.map(({ label, hint, icon, kind, type }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => {
              onClose();
              addItem(trip, kind, { type, day });
            }}
            style={({ pressed }) => [styles.choice, pressed && { opacity: 0.6 }]}>
            <View style={styles.choiceIcon}>
              <Icon name={icon} tint={color.sign} />
            </View>
            <View style={styles.flex}>
              <Type as="heading">{label}</Type>
              <Type as="small" tint={color.muted}>
                {hint}
              </Type>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  facts: { flexDirection: 'row', gap: 14, alignItems: 'center', marginTop: 4 },
  fact: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  card: { borderRadius: 6, backgroundColor: color.card },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  check: { width: 48, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, paddingVertical: 12, paddingRight: 8 },
  name: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  backdrop: { justifyContent: 'flex-end', backgroundColor: 'rgba(21, 23, 28, 0.6)' },
  sheet: {
    padding: 20,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    backgroundColor: color.floor,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  sheetTitle: { marginBottom: 8 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64 },
  choiceIcon: {
    width: 46,
    height: 46,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.ink,
  },
});
