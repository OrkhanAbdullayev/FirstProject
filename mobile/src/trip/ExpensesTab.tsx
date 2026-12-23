import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Empty, Icon, Type } from '@/components/ui';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { categoryOf, costOf, summarize, titleOf } from '@/lib/plan';
import { color } from '@/theme';
import { CATEGORIES } from './labels';
import { addItem, openItem, type TabProps } from './shared';

export function ExpensesTab({ trip, canEdit }: TabProps) {
  const { total, percent, byCategory, byPassenger } = summarize(trip);
  const money = (amount: number) => formatMoney(amount, trip.currency);
  const left = trip.budget === null ? null : trip.budget - total;
  const day = (item: (typeof trip.items)[number]) => item.paidOn ?? item.date ?? '';
  const paid = trip.items.filter((item) => costOf(item) > 0).sort((a, b) => (day(a) < day(b) ? 1 : -1));
  const nameOf = (id: string | null) => trip.passengers.find((p) => p.id === id)?.name;

  return (
    <>
      <View style={styles.total}>
        <Type as="small" tint={color.onInkMuted}>
          Spent so far
        </Type>
        <View style={styles.totalLine}>
          <Type as="hero" tint={color.sign} adjustsFontSizeToFit numberOfLines={1} style={styles.flex}>
            {money(total)}
          </Type>
          {percent !== null && (
            <Type as="title" tint="#FFFFFF">
              {percent}%
            </Type>
          )}
        </View>
        {trip.budget !== null && left !== null && percent !== null && (
          <>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.min(100, percent)}%`, backgroundColor: left < 0 ? '#FF7A6E' : color.sign }]} />
            </View>
            <Type tint="#FFFFFF">
              {left < 0
                ? `${money(-left)} over the budget of ${money(trip.budget)}`
                : `${percent}% of the budget used, ${money(left)} left of ${money(trip.budget)}`}
            </Type>
          </>
        )}
      </View>

      {canEdit && <Button label="Add expense" icon="plus" onPress={() => addItem(trip, 'expense')} />}

      {paid.length === 0 && (
        <Empty icon="cash" title="No expenses yet" hint="Prices on transport, stays and activities are counted here too." />
      )}

      {byCategory.length > 0 && (
        <View style={styles.card}>
          <Type as="heading">By category</Type>
          {byCategory.map(({ category, amount }) => (
            <View key={category} style={styles.category}>
              <View style={styles.line}>
                <Icon name={CATEGORIES[category].icon} size={18} />
                <Type style={styles.flex}>{CATEGORIES[category].label}</Type>
                <Type as="small" tint={color.muted}>
                  {Math.round((amount / total) * 100)}%
                </Type>
                <Type as="strong">{money(amount)}</Type>
              </View>
              <View style={styles.bar}>
                <View style={[styles.barFill, { width: `${(amount / total) * 100}%` }]} />
              </View>
            </View>
          ))}
        </View>
      )}

      {total > 0 && byPassenger.length > 1 && (
        <View style={styles.card}>
          <Type as="heading">By passenger</Type>
          <Type as="small" tint={color.muted}>
            Costs are split equally between the people they are for.
          </Type>
          {byPassenger.map((p) => {
            const balance = p.paid - p.share;
            return (
              <View key={p.id} style={styles.person}>
                <View style={styles.line}>
                  <Type as="strong" style={styles.flex}>
                    {p.name}
                  </Type>
                  <Type as="strong">{money(p.share)}</Type>
                </View>
                <View style={styles.line}>
                  <Type as="small" tint={color.muted} style={styles.flex}>
                    Paid {money(p.paid)}
                  </Type>
                  {balance !== 0 && (
                    <Type as="small" tint={color.muted}>
                      {balance > 0 ? `gets back ${money(balance)}` : `owes ${money(-balance)}`}
                    </Type>
                  )}
                </View>
                <Type as="small" tint={color.muted}>
                  {p.journeys === 1 ? '1 journey' : `${p.journeys} journeys`}
                </Type>
              </View>
            );
          })}
        </View>
      )}

      {paid.map((item) => {
        const who = nameOf(item.paidBy);
        return (
          <Pressable
            key={item.id}
            accessibilityRole={canEdit ? 'button' : undefined}
            disabled={!canEdit}
            onPress={() => openItem(trip, item)}
            style={({ pressed }) => [styles.expense, pressed && { opacity: 0.7 }]}>
            <Icon name={CATEGORIES[categoryOf(item)].icon} tint={color.muted} />
            <View style={styles.flex}>
              <Type as="strong">{titleOf(item)}</Type>
              <Type as="small" tint={color.muted}>
                {[day(item) && formatDate(day(item)), who && `paid by ${who}`].filter(Boolean).join(', ')}
              </Type>
            </View>
            {item.files.length > 0 && <Icon name="paperclip" size={16} tint={color.muted} />}
            <Type as="strong">{money(costOf(item))}</Type>
          </Pressable>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  total: { padding: 18, gap: 4, borderRadius: 10, backgroundColor: color.ink },
  totalLine: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  track: { height: 10, borderRadius: 5, marginVertical: 8, backgroundColor: '#3A3F4B', overflow: 'hidden' },
  fill: { height: '100%' },
  card: { padding: 16, gap: 12, borderRadius: 8, backgroundColor: color.card },
  category: { gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bar: { height: 6, borderRadius: 3, backgroundColor: color.floor, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: color.ink },
  person: { gap: 2, paddingTop: 10, borderTopWidth: 1, borderTopColor: color.line },
  expense: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 6, backgroundColor: color.card },
});
