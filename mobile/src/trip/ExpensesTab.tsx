import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Empty, Icon, Type } from '@/components/ui';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { summarize } from '@/lib/plan';
import type { Trip } from '@/lib/types';
import { color } from '@/theme';
import { CATEGORIES } from './labels';

export function ExpensesTab({ trip, canEdit }: { trip: Trip; canEdit: boolean }) {
  const { total, byCategory, byPerson } = summarize(trip.expenses);
  const money = (amount: number) => formatMoney(amount, trip.currency);
  const left = trip.budget === null ? null : trip.budget - total;

  return (
    <>
      <View style={styles.total}>
        <Type as="small" tint={color.onInkMuted}>
          Spent so far
        </Type>
        <Type as="hero" tint={color.sign} adjustsFontSizeToFit numberOfLines={1}>
          {money(total)}
        </Type>
        {trip.budget !== null && left !== null && (
          <>
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  { width: `${Math.min(100, (total / trip.budget) * 100)}%`, backgroundColor: left < 0 ? '#FF7A6E' : color.sign },
                ]}
              />
            </View>
            <Type tint="#FFFFFF">
              {left < 0 ? `${money(-left)} over the budget of ` : `${money(left)} left of `}
              {money(trip.budget)}
            </Type>
          </>
        )}
      </View>

      {canEdit && (
        <Button
          label="Add expense"
          icon="plus"
          onPress={() => router.push({ pathname: '/trip/[id]/expense', params: { id: trip.id } })}
        />
      )}

      {trip.expenses.length === 0 && (
        <Empty icon="cash" title="No expenses yet" hint="Every expense added here counts toward the trip total." />
      )}

      {byCategory.length > 1 && (
        <View style={styles.card}>
          <Type as="heading">By category</Type>
          {byCategory.map(({ category, amount }) => (
            <View key={category} style={styles.category}>
              <View style={styles.line}>
                <Icon name={CATEGORIES[category].icon} size={18} />
                <Type style={styles.flex}>{CATEGORIES[category].label}</Type>
                <Type as="strong">{money(amount)}</Type>
              </View>
              <View style={styles.bar}>
                <View style={[styles.barFill, { width: `${(amount / total) * 100}%` }]} />
              </View>
            </View>
          ))}
        </View>
      )}

      {byPerson.length > 1 && (
        <View style={styles.card}>
          <Type as="heading">Who paid</Type>
          {byPerson.map((person) => (
            <View key={person.id} style={styles.line}>
              <Type style={styles.flex}>{person.name}</Type>
              <Type as="strong">{money(person.amount)}</Type>
            </View>
          ))}
        </View>
      )}

      {trip.expenses.map((expense) => (
        <Pressable
          key={expense.id}
          accessibilityRole={canEdit ? 'button' : undefined}
          disabled={!canEdit}
          onPress={() => router.push({ pathname: '/trip/[id]/expense', params: { id: trip.id, itemId: expense.id } })}
          style={({ pressed }) => [styles.expense, pressed && { opacity: 0.7 }]}>
          <Icon name={CATEGORIES[expense.category].icon} size={22} tint={color.muted} />
          <View style={styles.flex}>
            <Type as="strong">{expense.title}</Type>
            <Type as="small" tint={color.muted}>
              {formatDate(expense.date)}, paid by {expense.paidByName ?? 'a former member'}
            </Type>
          </View>
          <Type as="strong">{money(expense.amount)}</Type>
        </Pressable>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  total: { padding: 18, gap: 4, borderRadius: 10, backgroundColor: color.ink },
  track: { height: 10, borderRadius: 5, marginVertical: 8, backgroundColor: '#3A3F4B', overflow: 'hidden' },
  fill: { height: '100%' },
  card: { padding: 16, gap: 12, borderRadius: 8, backgroundColor: color.card },
  category: { gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bar: { height: 6, borderRadius: 3, backgroundColor: color.floor, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: color.ink },
  expense: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 6, backgroundColor: color.card },
});
