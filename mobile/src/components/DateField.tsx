import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { formatDate, MONTHS, monthGrid, parts, parseTime, today, typeTime } from '@/lib/dates';
import { color } from '@/theme';
import { Button, Field, IconButton, PickField, Type } from './ui';

/** A calendar drawn by the app, so both platforms look and behave the same. */
export function DateField({
  label,
  value,
  onChange,
  openAt,
  optional = false,
  years = false,
  required = false,
}: {
  label: string;
  value: string | null;
  onChange: (date: string | null) => void;
  /** The month shown when nothing is chosen yet. */
  openAt?: string;
  optional?: boolean;
  /** Adds buttons to move by a year, for birthdays and passports. */
  years?: boolean;
  required?: boolean;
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
    <>
      <PickField
        label={label}
        value={value && formatDate(value)}
        placeholder="Choose a day"
        required={required}
        icon="calendar-blank"
        onPress={() => setMonth(parts(value ?? openAt ?? today()))}
      />

      <Modal visible={month !== null} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close calendar" />
          {month && (
            <View style={styles.sheet}>
              <View style={styles.bar}>
                {years && <IconButton name="chevron-double-left" label="Previous year" onPress={() => move(-12)} />}
                <IconButton name="chevron-left" label="Previous month" onPress={() => move(-1)} />
                <Type as="heading">
                  {MONTHS[month.month - 1]} {month.year}
                </Type>
                <IconButton name="chevron-right" label="Next month" onPress={() => move(1)} />
                {years && <IconButton name="chevron-double-right" label="Next year" onPress={() => move(12)} />}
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
    </>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

/**
 * A 24-hour time that can be typed or picked, and starts empty.
 * Holds the raw text; read it with parseTime when saving.
 */
export function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [hour, minute] = (parseTime(value) ?? value).split(':');
  const close = () => setOpen(false);
  return (
    <>
      <View>
        <Field
          label={label}
          value={value}
          onChangeText={(text) => onChange(typeTime(text))}
          onBlur={() => onChange(parseTime(value) ?? value)}
          placeholder="--:--"
          keyboardType="number-pad"
          maxLength={5}
          style={styles.time}
        />
        <View style={styles.clock}>
          <IconButton name="clock-outline" label={`Pick: ${label}`} tint={color.muted} onPress={() => setOpen(true)} />
        </View>
      </View>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close time picker" />
          <View style={styles.sheet}>
            <Type as="title" style={styles.center}>
              {label} {hour || '--'}:{minute || '--'}
            </Type>
            <Grid name="hour" values={HOURS} chosen={hour} onPick={(h) => onChange(`${h}:${minute || '00'}`)} />
            <Type as="small" tint={color.muted} style={styles.center}>
              Minutes
            </Type>
            <Grid
              name="minute"
              values={MINUTES}
              chosen={minute}
              onPick={(m) => {
                onChange(`${hour || '12'}:${m}`);
                close();
              }}
            />
            <View style={styles.actions}>
              <Button
                label="No time"
                kind="plain"
                style={styles.action}
                onPress={() => {
                  onChange('');
                  close();
                }}
              />
              <Button label="Done" style={styles.action} onPress={close} />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

function Grid({
  name,
  values,
  chosen,
  onPick,
}: {
  name: string;
  values: string[];
  chosen: string | undefined;
  onPick: (value: string) => void;
}) {
  return (
    <View style={styles.grid}>
      {values.map((v) => (
        <Pressable
          key={v}
          accessibilityRole="button"
          accessibilityLabel={`${name} ${v}`}
          accessibilityState={{ selected: v === chosen }}
          onPress={() => onPick(v)}
          style={[styles.cell, v === chosen && styles.selected]}>
          <Type as="strong">{v}</Type>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(21, 23, 28, 0.6)', justifyContent: 'center', padding: 20 },
  sheet: { backgroundColor: color.card, borderRadius: 10, padding: 14, width: '100%', maxWidth: 380, alignSelf: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: 6 },
  day: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  today: { borderWidth: 1, borderColor: color.muted },
  selected: { backgroundColor: color.sign, borderWidth: 0 },
  clear: { marginTop: 12 },
  center: { textAlign: 'center' },
  time: { paddingRight: 44 },
  clock: { position: 'absolute', right: 2, bottom: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginVertical: 8 },
  cell: { width: '16.66%', height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  action: { flex: 1 },
});
