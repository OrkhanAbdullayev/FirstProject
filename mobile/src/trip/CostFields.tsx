import { StyleSheet, View } from 'react-native';
import { DateField } from '@/components/DateField';
import { Button, Choice, Field, IconButton, Labelled, Type } from '@/components/ui';
import { formatMoney, parseMoney } from '@/lib/money';
import type { Extra, Trip } from '@/lib/types';
import { color, font } from '@/theme';

export interface Cost {
  /** As typed. */
  price: string;
  extras: { label: string; amount: string }[];
  paidBy: string | null;
  paidOn: string | null;
}

/** Reads the typed amounts, or says what is wrong with them. */
export function readCost(cost: Cost, currency: string): { price: number | null; extras: Extra[] } | string {
  const price = cost.price.trim() ? parseMoney(cost.price, currency) : null;
  if (cost.price.trim() && price === null) return 'Enter the price as a number, like 45 or 45.50';
  const extras: Extra[] = [];
  for (const { label, amount } of cost.extras) {
    if (!amount.trim()) continue;
    const value = parseMoney(amount, currency);
    if (value === null) return `Enter the cost of "${label}" as a number`;
    extras.push({ label: label.trim() || 'Extra', amount: value });
  }
  return { price, extras };
}

export function CostFields({
  trip,
  cost,
  onChange,
  presets,
  big = false,
}: {
  trip: Trip;
  cost: Cost;
  onChange: (cost: Cost) => void;
  /** Names of common extra costs; none hides that part. */
  presets: string[];
  big?: boolean;
}) {
  const set = (patch: Partial<Cost>) => onChange({ ...cost, ...patch });
  const setExtra = (index: number, patch: Partial<Cost['extras'][number]>) =>
    set({ extras: cost.extras.map((e, i) => (i === index ? { ...e, ...patch } : e)) });
  const read = readCost(cost, trip.currency);
  const total = typeof read === 'string' ? 0 : (read.price ?? 0) + read.extras.reduce((sum, e) => sum + e.amount, 0);

  return (
    <>
      <Field
        label={big ? `Amount in ${trip.currency}` : `Price in ${trip.currency}`}
        value={cost.price}
        onChangeText={(price) => set({ price })}
        keyboardType="decimal-pad"
        placeholder="0"
        style={big && { fontFamily: font.signBold, fontSize: 34, height: 68 }}
      />
      {presets.length > 0 && (
        <Labelled label="Additional costs (optional)">
          {cost.extras.map((extra, i) => (
            <View key={i} style={styles.extra}>
              <View style={styles.name}>
                <Field label="For" value={extra.label} onChangeText={(label) => setExtra(i, { label })} maxLength={60} />
              </View>
              <View style={styles.flex}>
                <Field
                  label={`Cost ${i + 1}`}
                  value={extra.amount}
                  onChangeText={(amount) => setExtra(i, { amount })}
                  keyboardType="decimal-pad"
                  placeholder="0"
                />
              </View>
              <IconButton
                name="close"
                label={`Remove ${extra.label || 'cost'}`}
                onPress={() => set({ extras: cost.extras.filter((_, j) => j !== i) })}
              />
            </View>
          ))}
          <View style={styles.presets}>
            {presets.map((label) => (
              <Button
                key={label}
                label={label}
                icon="plus"
                kind="plain"
                style={styles.preset}
                onPress={() => set({ extras: [...cost.extras, { label: label === 'Other' ? '' : label, amount: '' }] })}
              />
            ))}
          </View>
          {cost.extras.length > 0 && total > 0 && (
            <Type as="strong" tint={color.muted}>
              Total {formatMoney(total, trip.currency)}
            </Type>
          )}
        </Labelled>
      )}
      {(total > 0 || big) && (
        <>
          <Labelled label="Paid by">
            <Choice
              options={trip.passengers.map((p) => ({ value: p.id, label: p.name }))}
              value={cost.paidBy}
              onChange={(paidBy) => set({ paidBy })}
            />
          </Labelled>
          <DateField label="Paid on" value={cost.paidOn} onChange={(paidOn) => set({ paidOn })} />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  name: { flex: 1.4 },
  extra: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: { minHeight: 44, paddingHorizontal: 12 },
});
