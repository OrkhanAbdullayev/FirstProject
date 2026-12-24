import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { DateField } from '@/components/DateField';
import { Button, Choice, Field, IconButton, Labelled, Type } from '@/components/ui';
import { formatMoney, parseMoney, readShares } from '@/lib/money';
import { partsOf } from '@/lib/plan';
import type { Extra, Trip } from '@/lib/types';
import { color, font } from '@/theme';

export interface Cost {
  /** As typed. */
  price: string;
  extras: { label: string; amount: string }[];
  /** A passenger, or "each" when everyone paid their own part. */
  payer: string | null;
  paidOn: string | null;
  split: 'equal' | 'custom';
  /** Amounts typed per passenger. */
  parts: Record<string, string>;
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

interface Props {
  trip: Trip;
  cost: Cost;
  onChange: (patch: Partial<Cost>) => void;
}

export const PriceField = ({ trip, cost, onChange, big = false }: Props & { big?: boolean }) => (
  <Field
    label={big ? `Amount in ${trip.currency}` : `Price in ${trip.currency}`}
    required={big}
    value={cost.price}
    onChangeText={(price) => onChange({ price })}
    keyboardType="decimal-pad"
    placeholder="0"
    style={big && { fontFamily: font.signBold, fontSize: 34, height: 68 }}
  />
);

/** Who paid and what everyone's part is. Appears once there is something to pay. */
export function PaymentFields({ trip, cost, onChange, passengerIds }: Props & { passengerIds: string[] }) {
  const read = readCost(cost, trip.currency);
  if (typeof read === 'string') return null;
  const total = (read.price ?? 0) + read.extras.reduce((sum, e) => sum + e.amount, 0);
  if (total === 0) return null;
  const money = (amount: number) => formatMoney(amount, trip.currency);
  const people = trip.passengers.filter((p) => passengerIds.length === 0 || passengerIds.includes(p.id));
  const ids = people.map((p) => p.id);
  const equal = partsOf({ ...read, passengerIds, shares: null }, trip.passengers);
  const shares = readShares(ids, cost.parts, total, trip.currency);
  const custom = cost.split === 'custom';

  return (
    <>
      <Labelled label="Who paid">
        <Choice
          options={[
            ...trip.passengers.map((p) => ({ value: p.id, label: p.name, person: p })),
            ...(people.length > 1 ? [{ value: 'each', label: 'Each paid their own', icon: 'account-cash' as const }] : []),
          ]}
          value={cost.payer}
          onChange={(payer) => onChange({ payer })}
        />
      </Labelled>
      {people.length > 1 && (
        <Labelled label="Split between them">
          <Choice<Cost['split']>
            options={[
              { value: 'equal', label: 'Equally' },
              { value: 'custom', label: 'By amount' },
            ]}
            value={cost.split}
            onChange={(split) => onChange({ split })}
          />
          <View style={styles.parts}>
            {people.map((person) => (
              <View key={person.id} style={styles.part}>
                <Avatar person={person} size={28} />
                <Type as="strong" style={styles.flex} numberOfLines={1}>
                  {person.name}
                </Type>
                {custom ? (
                  <View style={styles.amount}>
                    <Field
                      label=""
                      accessibilityLabel={`Part of ${person.name}`}
                      value={cost.parts[person.id] ?? ''}
                      onChangeText={(text) => onChange({ parts: { ...cost.parts, [person.id]: text } })}
                      keyboardType="decimal-pad"
                      // An empty field gets what is left, so show how much that is.
                      placeholder={typeof shares === 'string' ? '0' : String(money(shares[person.id] ?? 0))}
                      style={styles.input}
                    />
                  </View>
                ) : (
                  <Type as="strong">{money(equal.get(person.id) ?? 0)}</Type>
                )}
              </View>
            ))}
            <Type as="small" tint={custom && typeof shares === 'string' ? color.danger : color.muted}>
              {custom && typeof shares === 'string' ? shares : `Total ${money(total)}`}
            </Type>
          </View>
        </Labelled>
      )}
      <DateField label="Paid on" value={cost.paidOn} onChange={(paidOn) => onChange({ paidOn })} />
    </>
  );
}

export function ExtraFields({ cost, onChange, presets }: Omit<Props, 'trip'> & { presets: string[] }) {
  const setExtra = (index: number, patch: Partial<Cost['extras'][number]>) =>
    onChange({ extras: cost.extras.map((e, i) => (i === index ? { ...e, ...patch } : e)) });
  return (
    <Labelled label="Additional costs">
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
            onPress={() => onChange({ extras: cost.extras.filter((_, j) => j !== i) })}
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
            onPress={() => onChange({ extras: [...cost.extras, { label: label === 'Other' ? '' : label, amount: '' }] })}
          />
        ))}
      </View>
    </Labelled>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  name: { flex: 1.4 },
  extra: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: { minHeight: 44, paddingHorizontal: 12 },
  parts: { gap: 10, padding: 14, borderRadius: 8, backgroundColor: color.card },
  part: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 },
  amount: { width: 130 },
  input: { minHeight: 44, paddingVertical: 8, textAlign: 'right' },
});
