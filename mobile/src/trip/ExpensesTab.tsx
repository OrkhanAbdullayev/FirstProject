import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Empty, Icon, LinkRow, Segments, Type } from '@/components/ui';
import { formatMoney } from '@/lib/money';
import { summarize, type PassengerStats } from '@/lib/plan';
import type { Trip } from '@/lib/types';
import { color } from '@/theme';
import { entriesOf, ExpenseList, totalsOf } from './ExpenseList';
import { CATEGORIES } from './labels';
import type { TabProps } from './shared';
import { Filter } from './TicketsTab';

const VIEWS = [
  { value: 'summary', label: 'Summary' },
  { value: 'history', label: 'History' },
] as const;

export function ExpensesTab({ trip }: TabProps) {
  const [view, setView] = useState<(typeof VIEWS)[number]['value']>('summary');
  return (
    <>
      <Segments options={[...VIEWS]} value={view} onChange={setView} />
      {view === 'summary' ? <Summary trip={trip} /> : <History trip={trip} />}
    </>
  );
}

function Summary({ trip }: { trip: Trip }) {
  const { total, budget, byCategory, byPassenger, debts } = summarize(trip);
  const money = (amount: number) => formatMoney(amount, trip.currency);
  // Next to the budget, the currency is only needed once.
  const plain = (amount: number) => money(amount).replace(` ${trip.currency}`, '');
  const shareOf = (amount: number) => (total > 0 ? amount / total : 0);
  const left = budget === null ? null : budget - total;

  return (
    <>
      <View style={styles.total}>
        <Type as="small" tint={color.onInkMuted}>
          {budget === null ? 'Spent so far' : 'Spent / budget'}
        </Type>
        <Type as="hero" tint={color.sign}>
          {budget === null ? money(total) : plain(total)}
          {budget !== null && (
            <Type as="title" tint="#FFFFFF">
              {' / '}
              {money(budget)}
            </Type>
          )}
        </Type>
        {left !== null && (
          <>
            <Track part={budget ? total / budget : 1} over={left < 0} dark />
            <Type as="strong" tint="#FFFFFF">
              {left < 0 ? `${money(-left)} over budget` : `${money(left)} left to spend`}
            </Type>
          </>
        )}
      </View>

      <View style={styles.card}>
        <Type as="heading">Budget per person</Type>
        {byPassenger.map((person) => (
          <BudgetRow key={person.id} person={person} money={money} plain={plain} />
        ))}
      </View>

      {total === 0 && <Empty icon="cash" title="No expenses yet" hint="Prices on transport, stays and activities are counted here too." />}

      {total > 0 && (
        <View style={styles.card}>
          <Type as="heading">By category</Type>
          {byCategory.map(({ category, amount }) => (
            <Bar key={category} label={CATEGORIES[category].label} amount={money(amount)} part={shareOf(amount)}>
              <Icon name={CATEGORIES[category].icon} size={20} />
            </Bar>
          ))}
        </View>
      )}

      {total > 0 && byPassenger.length > 1 && (
        <View style={styles.card}>
          <Type as="heading">By passenger</Type>
          {[...byPassenger]
            .sort((a, b) => b.spent - a.spent)
            .map((p) => (
              <Bar
                key={p.id}
                label={p.name}
                amount={money(p.spent)}
                part={shareOf(p.spent)}
                hint={`Paid ${money(p.paid)}, ${p.journeys === 1 ? '1 journey' : `${p.journeys} journeys`}`}>
                <Avatar person={p} size={26} />
              </Bar>
            ))}
        </View>
      )}

      {debts.length > 0 && (
        <View style={styles.card}>
          <Type as="heading">To settle up</Type>
          {debts.map((debt, i) => (
            <View key={i} style={styles.line}>
              <Type style={styles.flex}>
                {debt.from} pays {debt.to}
              </Type>
              <Type as="strong">{money(debt.amount)}</Type>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

function BudgetRow({ person, money, plain }: Record<'money' | 'plain', (amount: number) => string> & { person: PassengerStats }) {
  const { limit, spent } = person;
  return (
    <View style={styles.block}>
      <View style={styles.line}>
        <Avatar person={person} size={26} />
        <Type as="strong" style={styles.flex} numberOfLines={1}>
          {person.name}
        </Type>
        <Type as="strong">
          {limit === null ? money(spent) : plain(spent)}
          <Type tint={color.muted}>{limit === null ? '' : ` / ${money(limit)}`}</Type>
        </Type>
      </View>
      {limit !== null ? (
        <>
          <Track part={limit ? spent / limit : 1} over={spent > limit} />
          <Type as="small" tint={spent > limit ? color.danger : color.muted}>
            {spent > limit ? `${money(spent - limit)} over budget` : `${money(limit - spent)} left`}
          </Type>
        </>
      ) : (
        <Type as="small" tint={color.muted}>
          No budget set
        </Type>
      )}
    </View>
  );
}

function Bar({
  label,
  amount,
  part,
  hint,
  children,
}: {
  label: string;
  amount: string;
  part: number;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.block}>
      <View style={styles.line}>
        {children}
        <Type style={styles.flex} numberOfLines={1}>
          {label}
        </Type>
        <Type as="small" tint={color.muted}>
          {Math.round(part * 100)}%
        </Type>
        <Type as="strong">{amount}</Type>
      </View>
      <Track part={part} />
      {hint && (
        <Type as="small" tint={color.muted}>
          {hint}
        </Type>
      )}
    </View>
  );
}

const Track = ({ part, over = false, dark = false }: { part: number; over?: boolean; dark?: boolean }) => (
  <View style={[styles.track, dark && styles.trackDark]}>
    <View
      style={[
        styles.fill,
        {
          width: `${Math.min(1, part) * 100}%`,
          backgroundColor: over ? (dark ? '#FF7A6E' : color.danger) : dark ? color.sign : color.ink,
        },
      ]}
    />
  </View>
);

function History({ trip }: { trip: Trip }) {
  const [person, setPerson] = useState('all');
  const entries = entriesOf([trip], person === 'all' ? undefined : (p) => p.id === person);
  return (
    <>
      {trip.passengers.length > 1 && (
        <Filter
          options={[{ value: 'all', label: 'Everyone' }, ...trip.passengers.map((p) => ({ value: p.id, label: p.name, person: p }))]}
          value={person}
          onChange={setPerson}
        />
      )}
      {entries.length === 0 ? (
        <Empty icon="cash" title="Nothing here yet" hint="Prices on transport, stays and activities are listed here too." />
      ) : (
        <Type as="heading">Total {totalsOf(entries)}</Type>
      )}
      <ExpenseList entries={entries} />
      <LinkRow icon="history" label="Expenses of all trips" onPress={() => router.push('/expenses')} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  total: { padding: 18, gap: 4, borderRadius: 10, backgroundColor: color.ink },
  card: { padding: 16, gap: 16, borderRadius: 8, backgroundColor: color.card },
  block: { gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { height: 8, borderRadius: 4, backgroundColor: color.floor, overflow: 'hidden' },
  trackDark: { height: 10, borderRadius: 5, marginVertical: 8, backgroundColor: '#3A3F4B' },
  fill: { height: '100%', borderRadius: 4 },
});
