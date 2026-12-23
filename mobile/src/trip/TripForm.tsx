import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { DateField } from '@/components/DateField';
import { CurrencyField, GeoSearch } from '@/components/Search';
import { Button, ErrorNote, Field, Icon, IconButton, Labelled, Type } from '@/components/ui';
import { countryName, flag } from '@/lib/geo';
import { amountText, parseMoney } from '@/lib/money';
import type { Destination, TripInput } from '@/lib/types';
import { color } from '@/theme';

export function TripForm({
  initial,
  submitLabel,
  currencyLocked = false,
  children,
  busy,
  error,
  onSubmit,
}: {
  initial?: TripInput;
  submitLabel: string;
  /** Existing expenses are recorded in the trip's currency, so it cannot change. */
  currencyLocked?: boolean;
  children?: ReactNode;
  busy: boolean;
  error: string | null;
  onSubmit: (trip: TripInput) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [destinations, setDestinations] = useState<Destination[]>(initial?.destinations ?? []);
  const [searching, setSearching] = useState(false);
  const [startDate, setStart] = useState<string | null>(initial?.startDate ?? null);
  const [endDate, setEnd] = useState<string | null>(initial?.endDate ?? null);
  const [currency, setCurrency] = useState(initial?.currency ?? 'USD');
  const [budget, setBudget] = useState(initial?.budget ? amountText(initial.budget, initial.currency) : '');
  const [problem, setProblem] = useState<string | null>(null);

  function submit() {
    const amount = budget.trim() ? parseMoney(budget, currency) : null;
    if (destinations.length === 0) return setProblem('Add at least one destination');
    if (!startDate || !endDate) return setProblem('Choose the first and last day');
    if (budget.trim() && amount === null) return setProblem('Enter the budget as a number, like 1500 or 1500.50');
    setProblem(null);
    onSubmit({ name, destinations, startDate, endDate, currency, budget: amount });
  }

  return (
    <>
      <Field label="Trip name" value={name} onChangeText={setName} placeholder="Spring in Georgia" maxLength={80} />
      <Labelled label="Destinations">
        {destinations.map((place, i) => (
          <View key={i} style={styles.destination}>
            {place.country ? <Type as="strong">{flag(place.country)}</Type> : <Icon name="map-marker" size={20} tint={color.muted} />}
            <Type as="strong" style={styles.flex}>
              {place.country ? `${place.name}, ${countryName(place.country)}` : place.name}
            </Type>
            <IconButton
              name="close"
              label={`Remove ${place.name}`}
              onPress={() => setDestinations(destinations.filter((_, j) => j !== i))}
            />
          </View>
        ))}
        <Button
          label={destinations.length > 0 ? 'Add another destination' : 'Search destinations'}
          icon="magnify"
          kind="plain"
          onPress={() => setSearching(true)}
        />
      </Labelled>
      {searching && (
        <GeoSearch
          title="Destination"
          onClose={() => setSearching(false)}
          onPick={({ name, country, lat, lng }) => setDestinations([...destinations, { name, country, lat, lng }])}
        />
      )}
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
      {currencyLocked ? (
        <Labelled label="Currency">
          <Type as="strong">{currency}</Type>
          <Type as="small" tint={color.muted}>
            It cannot change once the trip has expenses.
          </Type>
        </Labelled>
      ) : (
        <CurrencyField value={currency} onChange={setCurrency} />
      )}
      <Field
        label={`Budget in ${currency} (optional)`}
        value={budget}
        onChangeText={setBudget}
        keyboardType="decimal-pad"
        placeholder="1500"
      />
      {children}
      <ErrorNote message={problem ?? error} />
      <Button label={submitLabel} busy={busy} onPress={submit} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  destination: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    borderRadius: 6,
    backgroundColor: color.card,
  },
  pair: { flexDirection: 'row', gap: 12 },
});
