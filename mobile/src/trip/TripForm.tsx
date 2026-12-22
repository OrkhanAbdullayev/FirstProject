import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { DateField } from '@/components/DateField';
import { Button, Choice, ErrorNote, Field, Labelled } from '@/components/ui';
import { amountText, CURRENCIES, parseMoney } from '@/lib/money';
import type { TripInput } from '@/lib/types';

export function TripForm({
  initial,
  submitLabel,
  currencyLocked = false,
  busy,
  error,
  onSubmit,
}: {
  initial?: TripInput;
  submitLabel: string;
  /** Existing expenses are recorded in the trip's currency, so it cannot change. */
  currencyLocked?: boolean;
  busy: boolean;
  error: string | null;
  onSubmit: (trip: TripInput) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [destination, setDestination] = useState(initial?.destination ?? '');
  const [startDate, setStart] = useState<string | null>(initial?.startDate ?? null);
  const [endDate, setEnd] = useState<string | null>(initial?.endDate ?? null);
  const [currency, setCurrency] = useState(initial?.currency ?? 'USD');
  const [budget, setBudget] = useState(initial?.budget ? amountText(initial.budget, initial.currency) : '');
  const [problem, setProblem] = useState<string | null>(null);

  function submit() {
    const amount = budget.trim() ? parseMoney(budget, currency) : null;
    if (!startDate || !endDate) return setProblem('Choose the first and last day');
    if (budget.trim() && amount === null) return setProblem('Enter the budget as a number, like 1500 or 1500.50');
    setProblem(null);
    onSubmit({ name, destination, startDate, endDate, currency, budget: amount });
  }

  return (
    <>
      <Field label="Trip name" value={name} onChangeText={setName} placeholder="Spring in Georgia" maxLength={80} />
      <Field label="Destination" value={destination} onChangeText={setDestination} placeholder="Tbilisi" maxLength={80} />
      <View style={styles.pair}>
        <View style={styles.flex}>
          <DateField
            label="First day"
            value={startDate}
            onChange={(date) => {
              setStart(date);
              if (date && endDate && endDate < date) setEnd(date);
            }}
          />
        </View>
        <View style={styles.flex}>
          <DateField label="Last day" value={endDate} onChange={setEnd} openAt={startDate ?? undefined} />
        </View>
      </View>
      <Labelled label={currencyLocked ? 'Currency (fixed, because the trip has expenses)' : 'Currency'}>
        {currencyLocked ? (
          <Choice options={[{ value: currency, label: currency }]} value={currency} onChange={() => {}} />
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Choice options={CURRENCIES.map((c) => ({ value: c, label: c }))} value={currency} onChange={setCurrency} />
          </ScrollView>
        )}
      </Labelled>
      <Field
        label={`Budget in ${currency} (optional)`}
        value={budget}
        onChangeText={setBudget}
        keyboardType="decimal-pad"
        placeholder="1500"
      />
      <ErrorNote message={problem ?? error} />
      <Button label={submitLabel} busy={busy} onPress={submit} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pair: { flexDirection: 'row', gap: 12 },
});
