import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { formatDate, MONTHS, monthGrid, parts, parseTime, today } from '@/lib/dates';
import { color } from '@/theme';
import { Button, Field, Icon, IconButton, Labelled, Type } from './ui';

/** A calendar drawn by the app, so both platforms look and behave the same. */
export function DateField({
  label,
  value,
  onChange,
  openAt,
  optional = false,
}: {
  label: string;
  value: string | null;
  onChange: (date: string | null) => void;
  /** The month shown when nothing is chosen yet. */
  openAt?: string;
  optional?: boolean;
}) {
  const [month, setMonth] = useState<{ year: number; month: number } | null>(null);
  const close = () => setMonth(null);
  const pick = (date: string | null) => {
    onChange(date);
    close();
  };
  const move = (by: number) =>
    setMonth((m) => {
      if (!m) return m;
      const index = m.year * 12 + m.month - 1 + by;
      return { year: Math.floor(index / 12), month: (index % 12) + 1 };
    });

  return (
    <Labelled label={label}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? formatDate(value) : 'not set'}`}
        onPress={() => setMonth(parts(value ?? openAt ?? today()))}
        style={styles.input}>
        <Icon name="calendar-blank" size={20} tint={color.muted} />
        <Type as="strong" tint={value ? color.ink : color.muted}>
          {value ? formatDate(value) : 'Choose a day'}
        </Type>
      </Pressable>

      <Modal visible={month !== null} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close calendar" />
          {month && (
            <View style={styles.sheet}>
              <View style={styles.bar}>
                <IconButton name="chevron-left" label="Previous month" onPress={() => move(-1)} />
                <Type as="heading">
                  {MONTHS[month.month - 1]} {month.year}
                </Type>
                <IconButton name="chevron-right" label="Next month" onPress={() => move(1)} />
              </View>
              <View style={styles.week}>
                {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                  <Type key={d} as="small" tint={color.muted} style={styles.weekday}>
                    {d}
                  </Type>
                ))}
              </View>
              {monthGrid(month.year, month.month).map((week, i) => (
                <View key={i} style={styles.week}>
                  {week.map((date, j) =>
                    date ? (
                      <Pressable
                        key={date}
                        accessibilityRole="button"
                        accessibilityLabel={formatDate(date)}
                        accessibilityState={{ selected: date === value }}
                        onPress={() => pick(date)}
                        style={[styles.day, date === today() && styles.today, date === value && styles.selected]}>
                        <Type as="strong">{parts(date).day}</Type>
                      </Pressable>
                    ) : (
                      <View key={j} style={styles.day} />
                    ),
                  )}
                </View>
              ))}
              {optional && value && <Button label="Clear the day" kind="plain" onPress={() => pick(null)} style={styles.clear} />}
            </View>
          )}
        </View>
      </Modal>
    </Labelled>
  );
}

/** Holds the raw text; read it with parseTime when saving. */
export function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) {
  return (
    <Field
      label={label}
      value={value}
      onChangeText={onChange}
      onBlur={() => onChange(parseTime(value) ?? value)}
      placeholder="14:30"
      keyboardType="number-pad"
      maxLength={5}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: 6,
    backgroundColor: color.card,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(21, 23, 28, 0.6)', justifyContent: 'center', padding: 20 },
  sheet: { backgroundColor: color.card, borderRadius: 10, padding: 14, width: '100%', maxWidth: 380, alignSelf: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: 6 },
  day: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  today: { borderWidth: 1, borderColor: color.muted },
  selected: { backgroundColor: color.sign, borderWidth: 0 },
  clear: { marginTop: 12 },
});
