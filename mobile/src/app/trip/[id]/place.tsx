import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { DateField, TimeField } from '@/components/DateField';
import { Field, FormScreen } from '@/components/ui';
import { parseTime } from '@/lib/dates';
import type { PlaceInput, Trip } from '@/lib/types';
import { ItemActions, TripLoader, useItem } from '@/trip/ItemScreen';

export default function PlaceScreen() {
  return <TripLoader title="Place">{(trip) => <Form trip={trip} />}</TripLoader>;
}

function Form({ trip }: { trip: Trip }) {
  const params = useLocalSearchParams<{ itemId?: string; day?: string }>();
  const [initial] = useState(() => trip.places.find((p) => p.id === params.itemId));
  const item = useItem<PlaceInput>(trip.id, 'places', params.itemId);
  const [name, setName] = useState(initial?.name ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [day, setDay] = useState<string | null>(initial?.day ?? params.day ?? null);
  const [time, setTime] = useState(initial?.time ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [problem, setProblem] = useState<string | null>(null);

  function save() {
    const at = day ? parseTime(time) : null;
    if (day && time.trim() && !at) return setProblem('Enter the time like 14:30, or leave it empty');
    setProblem(null);
    void item.save({ name, address, notes, day, time: at, visited: initial?.visited ?? false });
  }

  return (
    <FormScreen title={initial ? 'Edit place' : 'Add place'}>
      <Field label="Place" value={name} onChangeText={setName} placeholder="Narikala fortress" maxLength={120} />
      <Field label="Address or area" value={address} onChangeText={setAddress} placeholder="Old Tbilisi" maxLength={200} />
      <DateField label="Day (optional)" value={day} onChange={setDay} openAt={trip.startDate} optional />
      {day && <TimeField label="Time (optional)" value={time} onChange={setTime} />}
      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Opening hours, what to see" multiline maxLength={1000} />
      <ItemActions item={item} problem={problem} noun="place" isNew={!params.itemId} onSave={save} />
    </FormScreen>
  );
}
