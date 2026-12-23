import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DateField, TimeField } from '@/components/DateField';
import { FilesField } from '@/components/Files';
import { Button, Choice, ErrorNote, Field, FormScreen, goBack, Labelled, MultiChoice, Type } from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { parseTime, today } from '@/lib/dates';
import { uploadFile, type LocalFile } from '@/lib/files';
import { amountText } from '@/lib/money';
import { categoryOf, type Category } from '@/lib/plan';
import { useAction } from '@/lib/queries';
import { useUserId } from '@/lib/session';
import type { ActivityType, Common, Item, Kind, Mode, TicketFile, TransportFields as Ride, Trip } from '@/lib/types';
import { color } from '@/theme';
import { CostFields, readCost, type Cost } from './CostFields';
import { ACTIVITIES, CATEGORIES, MODES, optionsOf } from './labels';
import { TransportFields } from './TransportFields';

/**
 * The fields of every kind at once, so that switching kinds loses nothing.
 * Times and amounts are kept as typed until saving.
 */
export type Draft = Omit<Common, 'time' | 'endTime' | 'price' | 'extras'> &
  Omit<Ride, 'stops'> &
  Cost & {
    time: string;
    endTime: string;
    stops: { place: string; arrives: string; departs: string; number: string }[];
    room: string;
    type: ActivityType;
    category: Category;
    saved: TicketFile[];
    added: LocalFile[];
  };
export type SetDraft = (patch: Partial<Draft>) => void;

const NOUN: Record<Kind, string> = { transport: 'transport', stay: 'stay', activity: 'activity', expense: 'expense' };
const ACTIVITY_OPTIONS = optionsOf(ACTIVITIES);
const CATEGORY_OPTIONS = optionsOf(CATEGORIES);
const MODE_OPTIONS = optionsOf(MODES);

function startDraft(trip: Trip, item: Item | undefined, me: string | null, type: ActivityType, day: string | null): Draft {
  const ride = item?.kind === 'transport' ? item : null;
  return {
    title: item?.title ?? '',
    date: item ? item.date : day,
    time: item?.time ?? '',
    endDate: item?.endDate ?? null,
    endTime: item?.endTime ?? '',
    address: item?.address ?? '',
    bookingRef: item?.bookingRef ?? '',
    notes: item?.notes ?? '',
    done: item?.done ?? false,
    passengerIds: item?.passengerIds ?? trip.passengers.map((p) => p.id),
    price: item?.price != null ? amountText(item.price, trip.currency) : '',
    extras: item?.extras.map((e) => ({ label: e.label, amount: amountText(e.amount, trip.currency) })) ?? [],
    paidBy: item?.paidBy ?? me,
    paidOn: item?.paidOn ?? today(),
    mode: ride?.mode ?? 'plane',
    carUse: ride?.carUse ?? null,
    origin: ride?.origin ?? '',
    destination: ride?.destination ?? '',
    carrier: ride?.carrier ?? '',
    number: ride?.number ?? '',
    seat: ride?.seat ?? '',
    route: ride?.route ?? 'direct',
    stops: ride?.stops.map((s) => ({ ...s, arrives: s.arrives ?? '', departs: s.departs ?? '' })) ?? [],
    room: item?.kind === 'stay' ? item.room : '',
    type: item?.kind === 'activity' ? item.type : type,
    category: item ? categoryOf(item) : 'food',
    saved: item?.files ?? [],
    added: [],
  };
}

/** An expense is saved as what it is, which is why it also shows up in Transport, Stay and Activities. */
function kindOfExpense(draft: Draft): { kind: Kind; mode?: Mode; type?: ActivityType } {
  if (draft.category === 'transport' || draft.category === 'stay') return { kind: draft.category };
  if (draft.category === 'food') return { kind: 'activity', type: 'meal' };
  if (draft.category === 'activities') return { kind: 'activity', type: draft.type === 'meal' ? 'sight' : draft.type };
  return { kind: 'expense' };
}

/** Collects the typed values, or returns what the person has to correct. */
function readDraft(draft: Draft, form: Kind, trip: Trip): object | string {
  const cost = readCost(draft, trip.currency);
  if (typeof cost === 'string') return cost;
  const read = (text: string) => (text.trim() ? parseTime(text) : null);
  const times = [draft.time, draft.endTime, ...draft.stops.flatMap((s) => [s.arrives, s.departs])];
  if (times.some((t) => t.trim() && !parseTime(t))) return 'Enter times like 14:30, or leave them empty';
  if (form === 'expense' && !cost.price) return 'Enter the amount as a number, like 45 or 45.50';

  const paid = cost.price !== null || cost.extras.length > 0;
  const { saved: _saved, added: _added, ...fields } = draft;
  const input = {
    ...fields,
    ...cost,
    kind: form,
    time: read(draft.time),
    endTime: read(draft.endTime),
    stops: draft.stops
      .filter((s) => s.place)
      .map((s) => ({ ...s, arrives: read(s.arrives), departs: read(s.departs) })),
    paidBy: paid ? draft.paidBy : null,
    paidOn: paid ? draft.paidOn : null,
  };
  if (form !== 'expense') return input;
  const target = kindOfExpense(draft);
  // A meal or a taxi paid for during the trip belongs to that day of the plan.
  const during = draft.paidOn && draft.paidOn >= trip.startDate && draft.paidOn <= trip.endDate;
  const planned = target.kind === 'activity' || target.kind === 'transport';
  return { ...input, ...target, date: draft.date ?? (during && planned ? draft.paidOn : null) };
}

export function ItemForm({
  trip,
  item,
  kind,
  type,
  day,
}: {
  trip: Trip;
  item?: Item;
  kind: Kind;
  type: ActivityType;
  day: string | null;
}) {
  const userId = useUserId();
  const me = trip.passengers.find((p) => p.userId === userId)?.id ?? null;
  const [draft, setDraft] = useState(() => startDraft(trip, item, me, type, day));
  const set: SetDraft = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const [problem, setProblem] = useState<string | null>(null);
  // Remembered when a file fails to upload, so that trying again does not add a second item.
  const itemId = useRef(item?.id);
  const path = `/trips/${trip.id}/items`;

  const save = useAction(async (input: object) => {
    if (itemId.current) await api('PUT', `${path}/${itemId.current}`, input);
    else itemId.current = (await api<{ id: string }>('POST', path, input)).id;
    for (const file of item?.files ?? []) {
      if (!draft.saved.includes(file)) await api('DELETE', `/trips/${trip.id}/files/${file.id}`);
    }
    for (const file of draft.added) {
      await uploadFile(trip.id, itemId.current, file);
      setDraft((d) => ({ ...d, added: d.added.filter((f) => f !== file) }));
    }
  });
  const remove = useAction(() => api('DELETE', `${path}/${item?.id}`));

  async function submit() {
    const input = readDraft(draft, kind, trip);
    if (typeof input === 'string') return setProblem(input);
    setProblem(null);
    if (await save.run(input)) goBack();
  }

  const noun = NOUN[kind];
  const people = trip.passengers.map((p) => ({ value: p.id, label: p.name }));
  return (
    <FormScreen title={`${item ? 'Edit' : 'Add'} ${kind === 'activity' && draft.type === 'meal' ? 'meal' : noun}`}>
      {kind === 'transport' && <TransportFields trip={trip} draft={draft} set={set} />}
      {kind === 'stay' && <StayFields trip={trip} draft={draft} set={set} />}
      {kind === 'activity' && <ActivityFields trip={trip} draft={draft} set={set} />}
      {kind === 'expense' && (
        <>
          <CostFields trip={trip} cost={draft} onChange={set} presets={[]} big />
          <Field label="What for" value={draft.title} onChangeText={(title) => set({ title })} placeholder="Dinner" maxLength={120} />
          <Labelled label="Category">
            <Choice options={CATEGORY_OPTIONS} value={draft.category} onChange={(category) => set({ category })} />
          </Labelled>
          {draft.category === 'transport' && (
            <Labelled label="Kind of transport">
              <Choice options={MODE_OPTIONS} value={draft.mode} onChange={(mode) => set({ mode })} tint={(m) => MODES[m].tint} />
            </Labelled>
          )}
          {!['shopping', 'other'].includes(draft.category) && (
            <Type as="small" tint={color.muted}>
              This also appears in {{ transport: 'Transport', stay: 'Stay' }[draft.category as string] ?? 'Activities'}, where you can add details later.
            </Type>
          )}
        </>
      )}

      {trip.passengers.length > 1 && (
        <Labelled label={{ transport: 'Passengers', stay: 'Who stays here', activity: 'Who goes', expense: 'Who it is for' }[kind]}>
          <MultiChoice options={people} value={draft.passengerIds} onChange={(passengerIds) => set({ passengerIds })} />
        </Labelled>
      )}
      {(kind === 'transport' || kind === 'stay') && (
        <Field
          label="Booking reference"
          value={draft.bookingRef}
          onChangeText={(bookingRef) => set({ bookingRef })}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={40}
        />
      )}
      {kind !== 'expense' && (
        <CostFields
          trip={trip}
          cost={draft}
          onChange={set}
          presets={kind === 'transport' ? ['Luggage', 'Seat', 'Other'] : kind === 'stay' ? ['Breakfast', 'City tax', 'Other'] : ['Other']}
        />
      )}
      <FilesField
        tripId={trip.id}
        saved={draft.saved}
        onRemoveSaved={(id) => set({ saved: draft.saved.filter((f) => f.id !== id) })}
        added={draft.added}
        onAdded={(added) => set({ added })}
      />
      <Field label="Notes" value={draft.notes} onChangeText={(notes) => set({ notes })} multiline maxLength={1000} />

      <ErrorNote message={problem ?? save.error ?? remove.error} />
      <Button label={`Save ${noun}`} busy={save.busy} onPress={() => void submit()} />
      {item && (
        <Button
          label={`Delete ${noun}`}
          kind="danger"
          busy={remove.busy}
          onPress={() =>
            confirm(
              `Delete this ${noun}?`,
              'It disappears from the plan, expenses and tickets, for everyone on the trip.',
              'Delete',
              async () => {
                if (await remove.run()) goBack();
              },
            )
          }
        />
      )}
    </FormScreen>
  );
}

interface Fields {
  trip: Trip;
  draft: Draft;
  set: SetDraft;
}

function StayFields({ trip, draft, set }: Fields) {
  return (
    <>
      <Field label="Hotel or place" value={draft.title} onChangeText={(title) => set({ title })} placeholder="Hotel Tiflis" maxLength={120} />
      <Field label="Address" value={draft.address} onChangeText={(address) => set({ address })} maxLength={200} />
      <View style={styles.pair}>
        <View style={styles.date}>
          <DateField label="Check in" value={draft.date} onChange={(date) => set({ date })} openAt={trip.startDate} optional />
        </View>
        <View style={styles.flex}>
          <TimeField label="From" value={draft.time} onChange={(time) => set({ time })} />
        </View>
      </View>
      <View style={styles.pair}>
        <View style={styles.date}>
          <DateField label="Check out" value={draft.endDate} onChange={(endDate) => set({ endDate })} openAt={draft.date ?? trip.startDate} optional />
        </View>
        <View style={styles.flex}>
          <TimeField label="Until" value={draft.endTime} onChange={(endTime) => set({ endTime })} />
        </View>
      </View>
      <Field label="Room" value={draft.room} onChangeText={(room) => set({ room })} maxLength={60} />
    </>
  );
}

function ActivityFields({ trip, draft, set }: Fields) {
  return (
    <>
      <Choice options={ACTIVITY_OPTIONS} value={draft.type} onChange={(type) => set({ type })} />
      <Field label="Name" value={draft.title} onChangeText={(title) => set({ title })} placeholder="Narikala fortress" maxLength={120} />
      <Field label="Address or area" value={draft.address} onChangeText={(address) => set({ address })} placeholder="Old Tbilisi" maxLength={200} />
      <View style={styles.pair}>
        <View style={styles.date}>
          <DateField label="Day (optional)" value={draft.date} onChange={(date) => set({ date })} openAt={trip.startDate} optional />
        </View>
        <View style={styles.flex}>
          <TimeField label="Time" value={draft.time} onChange={(time) => set({ time })} />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  date: { flex: 1.5 },
  pair: { flexDirection: 'row', gap: 12, alignItems: 'flex-end' },
});
