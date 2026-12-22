import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DateField, TimeField } from '@/components/DateField';
import { Choice, Field, FormScreen } from '@/components/ui';
import { parseTime } from '@/lib/dates';
import type { Mode, TicketInput, Trip } from '@/lib/types';
import { ItemActions, TripLoader, useItem } from '@/trip/ItemScreen';
import { MODES } from '@/trip/labels';

const OPTIONS = (Object.keys(MODES) as Mode[]).map((value) => ({ value, label: MODES[value].label, icon: MODES[value].icon }));

export default function TicketScreen() {
  return <TripLoader title="Ticket">{(trip) => <Form trip={trip} />}</TripLoader>;
}

function Form({ trip }: { trip: Trip }) {
  const { itemId } = useLocalSearchParams<{ itemId?: string }>();
  const [initial] = useState(() => trip.tickets.find((t) => t.id === itemId));
  const item = useItem<TicketInput>(trip.id, 'tickets', itemId);
  const [mode, setMode] = useState<Mode>(initial?.mode ?? 'plane');
  const [origin, setOrigin] = useState(initial?.origin ?? '');
  const [destination, setDestination] = useState(initial?.destination ?? '');
  const [departDate, setDepartDate] = useState<string | null>(initial?.departsAt.slice(0, 10) ?? trip.startDate);
  const [departTime, setDepartTime] = useState(initial?.departsAt.slice(11) ?? '');
  const [arriveDate, setArriveDate] = useState<string | null>(initial?.arrivesAt?.slice(0, 10) ?? null);
  const [arriveTime, setArriveTime] = useState(initial?.arrivesAt?.slice(11) ?? '');
  const [carrier, setCarrier] = useState(initial?.carrier ?? '');
  const [number, setNumber] = useState(initial?.number ?? '');
  const [seat, setSeat] = useState(initial?.seat ?? '');
  const [bookingRef, setBookingRef] = useState(initial?.bookingRef ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [problem, setProblem] = useState<string | null>(null);

  function save() {
    const departs = parseTime(departTime);
    const arrives = parseTime(arriveTime);
    if (!departDate || !departs) return setProblem('Enter the departure time, like 14:30');
    if (arriveTime.trim() && !arrives) return setProblem('Enter the arrival time, like 16:05');
    if (arriveDate && !arrives) return setProblem('Enter the arrival time, or clear the arrival day');
    setProblem(null);
    void item.save({
      mode,
      origin,
      destination,
      departsAt: `${departDate}T${departs}`,
      // Without its own day, the arrival is on the day of departure.
      arrivesAt: arrives ? `${arriveDate ?? departDate}T${arrives}` : null,
      carrier,
      number,
      seat,
      bookingRef,
      notes,
    });
  }

  return (
    <FormScreen title={initial ? 'Edit ticket' : 'Add ticket'}>
      <Choice options={OPTIONS} value={mode} onChange={setMode} tint={(m) => MODES[m].tint} />
      <View style={styles.pair}>
        <View style={styles.flex}>
          <Field label="From" value={origin} onChangeText={setOrigin} placeholder="Baku" maxLength={80} />
        </View>
        <View style={styles.flex}>
          <Field label="To" value={destination} onChangeText={setDestination} placeholder="Tbilisi" maxLength={80} />
        </View>
      </View>
      <View style={styles.pair}>
        <View style={styles.date}>
          <DateField label="Departure day" value={departDate} onChange={setDepartDate} openAt={trip.startDate} />
        </View>
        <View style={styles.flex}>
          <TimeField label="Departs at" value={departTime} onChange={setDepartTime} />
        </View>
      </View>
      <View style={styles.pair}>
        <View style={styles.date}>
          <DateField
            label="Arrival day (if different)"
            value={arriveDate}
            onChange={setArriveDate}
            openAt={departDate ?? trip.startDate}
            optional
          />
        </View>
        <View style={styles.flex}>
          <TimeField label="Arrives at" value={arriveTime} onChange={setArriveTime} />
        </View>
      </View>
      <Field label={MODES[mode].carrier} value={carrier} onChangeText={setCarrier} maxLength={80} />
      <View style={styles.pair}>
        <View style={styles.flex}>
          <Field label={MODES[mode].number} value={number} onChangeText={setNumber} autoCapitalize="characters" maxLength={30} />
        </View>
        <View style={styles.flex}>
          <Field label="Seat" value={seat} onChangeText={setSeat} autoCapitalize="characters" maxLength={30} />
        </View>
      </View>
      <Field
        label="Booking reference"
        value={bookingRef}
        onChangeText={setBookingRef}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={40}
      />
      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Terminal, baggage, platform" multiline maxLength={1000} />
      <ItemActions item={item} problem={problem} noun="ticket" isNew={!itemId} onSave={save} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  date: { flex: 1.6 },
  pair: { flexDirection: 'row', gap: 12 },
});
