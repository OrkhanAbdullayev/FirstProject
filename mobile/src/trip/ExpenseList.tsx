import { Pressable, StyleSheet, View } from 'react-native';
import { AvatarStack } from '@/components/Avatar';
import { Icon, Type } from '@/components/ui';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { canChange, categoryOf, costOf, partsOf, titleOf } from '@/lib/plan';
import type { ExpenseTrip, Item, Passenger, Trip } from '@/lib/types';
import { color } from '@/theme';
import { CATEGORIES } from './labels';
import { openItem } from './shared';

export interface Entry {
  trip: ExpenseTrip & Partial<Pick<Trip, 'role'>>;
  item: Item;
  /** The whole cost, or one passenger's part of it. */
  amount: number;
}

const dayOf = (item: Item) => item.paidOn ?? item.date ?? '';

/** What was spent, newest first. With `isPerson` only what that passenger took part in, and their part of it. */
export function entriesOf(trips: Entry['trip'][], isPerson?: (passenger: Passenger) => boolean): Entry[] {
  return trips
    .flatMap((trip) => {
      const person = isPerson && trip.passengers.find(isPerson);
      if (isPerson && !person) return [];
      return trip.items.map((item) => ({
        trip,
        item,
        amount: person ? (partsOf(item, trip.passengers).get(person.id) ?? 0) : costOf(item),
      }));
    })
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => (dayOf(a.item) < dayOf(b.item) ? 1 : -1));
}

/** One total per currency, because amounts in different ones cannot be added up. */
export function totalsOf(entries: Entry[]) {
  const totals = new Map<string, number>();
  for (const { trip, amount } of entries) totals.set(trip.currency, (totals.get(trip.currency) ?? 0) + amount);
  return [...totals].map(([currency, amount]) => formatMoney(amount, currency)).join(' + ') || '0';
}

export function ExpenseList({ entries, showTrip = false }: { entries: Entry[]; showTrip?: boolean }) {
  return entries.map(({ trip, item, amount }) => {
    const editable = trip.role !== undefined && canChange({ role: trip.role }, item);
    const payer = trip.passengers.find((p) => p.id === item.paidBy)?.name;
    const cost = costOf(item);
    const people = trip.passengers.filter((p) => partsOf(item, trip.passengers).has(p.id));
    return (
      <Pressable
        key={item.id}
        accessibilityRole={editable ? 'button' : undefined}
        disabled={!editable}
        onPress={() => openItem(trip, item)}
        style={({ pressed }) => [styles.expense, pressed && { opacity: 0.7 }]}>
        <Icon name={CATEGORIES[categoryOf(item)].icon} tint={color.muted} />
        <View style={styles.flex}>
          <Type as="strong">{titleOf(item)}</Type>
          <Type as="small" tint={color.muted}>
            {[
              dayOf(item) && formatDate(dayOf(item)),
              item.paidEach ? 'each paid their own' : payer && `paid by ${payer}`,
              showTrip && trip.name,
            ]
              .filter(Boolean)
              .join(', ')}
          </Type>
          <View style={styles.people}>
            <AvatarStack people={people} size={22} />
          </View>
        </View>
        <View style={styles.amount}>
          <Type as="strong">{formatMoney(amount, trip.currency)}</Type>
          {amount !== cost && (
            <Type as="small" tint={color.muted}>
              of {formatMoney(cost, trip.currency)}
            </Type>
          )}
          {item.files.length > 0 && <Icon name="paperclip" size={16} tint={color.muted} />}
        </View>
      </Pressable>
    );
  });
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  expense: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 8, backgroundColor: color.card },
  people: { marginTop: 6 },
  amount: { alignItems: 'flex-end' },
});
