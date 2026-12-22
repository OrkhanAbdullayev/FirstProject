import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { DateField } from '@/components/DateField';
import { Choice, Field, FormScreen, Labelled } from '@/components/ui';
import { today } from '@/lib/dates';
import { amountText, parseMoney } from '@/lib/money';
import { useUserId } from '@/lib/session';
import type { Category, ExpenseInput, Trip } from '@/lib/types';
import { font } from '@/theme';
import { ItemActions, TripLoader, useItem } from '@/trip/ItemScreen';
import { CATEGORIES } from '@/trip/labels';

const OPTIONS = (Object.keys(CATEGORIES) as Category[]).map((value) => ({ value, ...CATEGORIES[value] }));

export default function ExpenseScreen() {
  return <TripLoader title="Expense">{(trip) => <Form trip={trip} />}</TripLoader>;
}

function Form({ trip }: { trip: Trip }) {
  const { itemId } = useLocalSearchParams<{ itemId?: string }>();
  const userId = useUserId();
  const [initial] = useState(() => trip.expenses.find((e) => e.id === itemId));
  const item = useItem<ExpenseInput>(trip.id, 'expenses', itemId);
  const [amount, setAmount] = useState(initial ? amountText(initial.amount, trip.currency) : '');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [category, setCategory] = useState<Category>(initial?.category ?? 'food');
  const [date, setDate] = useState<string | null>(initial?.date ?? today());
  const [paidBy, setPaidBy] = useState<string | null>(initial ? initial.paidBy : userId);
  const [problem, setProblem] = useState<string | null>(null);

  const payers = trip.members.map((m) => ({ value: m.id, label: m.id === userId ? 'You' : m.name }));
  // Keep someone who has left the trip selectable on what they paid for.
  if (initial?.paidBy && !payers.some((p) => p.value === initial.paidBy)) {
    payers.push({ value: initial.paidBy, label: initial.paidByName ?? 'Former member' });
  }

  function save() {
    const minor = parseMoney(amount, trip.currency);
    if (!minor) return setProblem('Enter the amount as a number, like 45 or 45.50');
    if (!date) return setProblem('Choose the day');
    setProblem(null);
    void item.save({ title, amount: minor, category, date, paidBy });
  }

  return (
    <FormScreen title={initial ? 'Edit expense' : 'Add expense'}>
      <Field
        label={`Amount in ${trip.currency}`}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="0"
        style={{ fontFamily: font.signBold, fontSize: 34, height: 68 }}
      />
      <Field label="What for" value={title} onChangeText={setTitle} placeholder="Dinner" maxLength={120} />
      <Labelled label="Category">
        <Choice options={OPTIONS} value={category} onChange={setCategory} />
      </Labelled>
      <DateField label="Day" value={date} onChange={setDate} />
      <Labelled label="Paid by">
        <Choice options={payers} value={paidBy} onChange={setPaidBy} />
      </Labelled>
      <ItemActions item={item} problem={problem} noun="expense" isNew={!itemId} onSave={save} />
    </FormScreen>
  );
}
