import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DateField, TimeField } from '@/components/DateField';
import { FilesField } from '@/components/Files';
import { Button, Choice, ErrorNote, Field, FormScreen, goBack, Labelled, More, MultiChoice, Type } from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { parseTime, today } from '@/lib/dates';
import { uploadFile, type LocalFile } from '@/lib/files';
import { amountText, readShares } from '@/lib/money';
import { categoryOf, nameInLink, type Category } from '@/lib/plan';
import { useAction } from '@/lib/queries';
import { useUserId } from '@/lib/session';
import type { ActivityType, Common, Item, Kind, Mode, TicketFile, TransportFields as Ride, Trip } from '@/lib/types';
import { color } from '@/theme';
import { ExtraFields, PaymentFields, PriceField, readCost, type Cost } from './CostFields';
import { ACTIVITIES, CATEGORIES, MODES, optionsOf } from './labels';
import { FromTo, TransportDetails, TransportFields } from './TransportFields';

/**
 * The fields of every kind at once, so that switching kinds loses nothing.
 * Times and amounts are kept as typed until saving.
 */
export type Draft = Omit<Common, 'time' | 'endTime' | 'price' | 'extras' | 'paidBy' | 'paidEach' | 'paidOn' | 'shares'> &
  Omit<Ride, 'stops'> &
  Cost & {
    time: string;
    endTime: string;
    stops: { place: string; arrives: string; departs: string; number: string }[];
    room: string;
    /** Null until someone chooses. */
    type: ActivityType | null;
    category: Category;
    saved: TicketFile[];
    added: LocalFile[];
    /** Opens the optional part of the form. */
    showMore: boolean;
  };
export type SetDraft = (patch: Partial<Draft>) => void;

const NOUN: Record<Kind, string> = { transport: 'transport', stay: 'stay', activity: 'activity', expense: 'expense' };
const ACTIVITY_OPTIONS = optionsOf(ACTIVITIES);
const CATEGORY_OPTIONS = optionsOf(CATEGORIES);
const MODE_OPTIONS = optionsOf(MODES);

function startDraft(trip: Trip, item: Item | undefined, me: string | null, type: ActivityType | null, day: string | null): Draft {
  const ride = item?.kind === 'transport' ? item : null;
  const text = (amount: number) => amountText(amount, trip.currency);
  return {
    title: item?.title ?? '',
    date: item ? item.date : day,
    time: item?.time ?? '',
    endDate: item?.endDate ?? null,
    endTime: item?.endTime ?? '',
    address: item?.address ?? '',
    link: item?.link ?? '',
    bookingRef: item?.bookingRef ?? '',
    notes: item?.notes ?? '',
    done: item?.done ?? false,
    passengerIds: item?.passengerIds ?? trip.passengers.map((p) => p.id),
    price: item?.price != null ? amountText(item.price, trip.currency) : '',
    extras: item?.extras.map((e) => ({ label: e.label, amount: amountText(e.amount, trip.currency) })) ?? [],
    payer: item?.paidEach ? 'each' : (item?.paidBy ?? me),
    split: item?.shares ? 'custom' : 'equal',
    parts: Object.fromEntries(Object.entries(item?.shares ?? {}).map(([id, amount]) => [id, text(amount)])),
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
    showMore:
      item !== undefined &&
      ([item.bookingRef, item.notes, item.address].some(Boolean) ||
        item.extras.length > 0 ||
        (ride !== null && ([ride.carrier, ride.number, ride.seat].some(Boolean) || ride.route !== 'direct')) ||
        (item.kind === 'stay' && [item.room, item.link, item.time, item.endTime].some(Boolean))),
  };
}

/** An expense is saved as what it is, which is why it also shows up in Transport, Stay and Activities. */
function kindOfExpense(draft: Draft): { kind: Kind; mode?: Mode; type?: ActivityType } {
  if (draft.category === 'transport' || draft.category === 'stay') return { kind: draft.category };
  if (draft.category === 'food') return { kind: 'activity', type: 'meal' };
  if (draft.category === 'activities') return { kind: 'activity', type: draft.type === null || draft.type === 'meal' ? 'sight' : draft.type };
  return { kind: 'expense' };
}

/** People paste links with and without the start. */
function webAddress(link: string) {
  const text = link.trim();
  return text && !/^https?:\/\//i.test(text) ? `https://${text}` : text;
}

/** Collects the typed values, or returns what the person has to correct. */
function readDraft(draft: Draft, form: Kind, trip: Trip): object | string {
  const cost = readCost(draft, trip.currency);
  if (typeof cost === 'string') return cost;
  const read = (text: string) => (text.trim() ? parseTime(text) : null);
  const times = [draft.time, draft.endTime, ...draft.stops.flatMap((s) => [s.arrives, s.departs])];
  if (times.some((t) => t.trim() && !parseTime(t))) return 'Enter times like 14:30, or leave them empty';
  if (form === 'expense' && !cost.price) return 'Enter the amount as a number, like 45 or 45.50';

  if (form === 'transport' && !(draft.origin && draft.destination) && !draft.title) return 'Choose where it leaves from and where it goes';
  if (form === 'stay' && !draft.title.trim()) return 'Enter the name of the hotel or place';
  if (form === 'activity' && !draft.title.trim()) return 'Enter a name';

  const total = (cost.price ?? 0) + cost.extras.reduce((sum, e) => sum + e.amount, 0);
  const paid = total > 0;
  const everyone = trip.passengers.map((p) => p.id);
  const passengerIds = draft.passengerIds.length > 0 ? draft.passengerIds : everyone;
  const custom = paid && draft.split === 'custom' && passengerIds.length > 1;
  const shares = custom ? readShares(passengerIds, draft.parts, total, trip.currency) : null;
  if (typeof shares === 'string') return shares;
  const each = draft.payer === 'each' && passengerIds.length > 1;
  const { saved: _saved, added: _added, showMore: _more, payer, split: _split, parts: _parts, ...fields } = draft;
  const input = {
    ...fields,
    ...cost,
    kind: form,
    type: draft.type ?? 'sight',
    link: webAddress(draft.link),
    passengerIds: custom ? passengerIds : draft.passengerIds,
    shares,
    paidEach: paid && each,
    time: read(draft.time),
    endTime: read(draft.endTime),
    stops: draft.stops
      .filter((s) => s.place)
      .map((s) => ({ ...s, arrives: read(s.arrives), departs: read(s.departs) })),
    paidBy: paid && payer !== 'each' ? payer : null,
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
  type: ActivityType | null;
  day: string | null;
}) {
  const userId = useUserId();
  const me = trip.passengers.find((p) => p.userId === userId)?.id ?? null;
  const [draft, setDraft] = useState(() => startDraft(trip, item, me, type, day));
  const [problem, setProblem] = useState<string | null>(null);
  const set: SetDraft = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setProblem(null);
  };
  // Remembered when a file fails to upload, so that trying again does not add a second item.
  const itemId = useRef(item?.id);
  const path = `/trips/${trip.id}/items`;

  const save = useAction(async (input: object) => {
    if (itemId.current) await api('PUT', `${path}/${itemId.current}`, input);
    else itemId.current = (await api<{ id: string }>('POST', path, input)).id;
    for (const file of item?.files ?? []) {
      if (!draft.saved.includes(file)) await api('DELETE', `${path}/${itemId.current}/files/${file.id}`);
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

  const meal = kind === 'activity' && draft.type === 'meal';
  const noun = meal ? 'meal' : NOUN[kind];
  const cost = { trip, cost: draft, onChange: set };
  return (
    <FormScreen
      title={`${item ? 'Edit' : 'Add'} ${noun}`}
      footer={
        <>
          <ErrorNote message={problem ?? save.error ?? remove.error} />
          <Button label={`Save ${noun}`} busy={save.busy} onPress={() => void submit()} />
        </>
      }>
      {kind === 'transport' && <TransportFields trip={trip} draft={draft} set={set} />}
      {kind === 'stay' && <StayFields trip={trip} draft={draft} set={set} />}
      {kind === 'activity' && <ActivityFields trip={trip} draft={draft} set={set} chooseType={type !== 'meal' || item !== undefined} />}
      {kind === 'expense' && <ExpenseFields trip={trip} draft={draft} set={set} />}

      {kind !== 'expense' && <PriceField {...cost} />}
      {trip.passengers.length > 1 && (
        <Labelled label={{ transport: 'Passengers', stay: 'Who stays here', activity: 'Who goes', expense: 'Who it is for' }[kind]}>
          <MultiChoice
            options={trip.passengers.map((p) => ({ value: p.id, label: p.name, person: p }))}
            value={draft.passengerIds}
            onChange={(passengerIds) => set({ passengerIds })}
          />
        </Labelled>
      )}
      <PaymentFields {...cost} passengerIds={draft.passengerIds} />
      <FilesField
        tripId={trip.id}
        saved={draft.saved}
        onRemoveSaved={(id) => set({ saved: draft.saved.filter((f) => f.id !== id) })}
        added={draft.added}
        onAdded={(added) => set({ added })}
      />

      {/* A new key opens it when a boarding pass filled something in. */}
      <More key={String(draft.showMore)} open={draft.showMore} hint={MORE[kind]}>
        {kind === 'transport' && <TransportDetails draft={draft} set={set} />}
        {kind === 'stay' && <StayDetails draft={draft} set={set} />}
        {kind === 'activity' && <AddressField draft={draft} set={set} />}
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
        {kind !== 'expense' && <ExtraFields cost={draft} onChange={set} presets={EXTRAS[kind]} />}
        <Field label="Notes" value={draft.notes} onChangeText={(notes) => set({ notes })} multiline maxLength={1000} />
      </More>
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

const MORE: Record<Kind, string> = {
  transport: 'Stops, seats, booking, luggage, notes',
  stay: 'Address, room, booking, times, notes',
  activity: 'Address, extra costs, notes',
  expense: 'Notes',
};
const EXTRAS = {
  transport: ['Luggage', 'Seat', 'Other'],
  stay: ['Breakfast', 'City tax', 'Other'],
  activity: ['Other'],
};

interface Fields {
  trip: Trip;
  draft: Draft;
  set: SetDraft;
}

const AddressField = ({ draft, set }: Omit<Fields, 'trip'>) => (
  <Field label="Address or area" value={draft.address} onChangeText={(address) => set({ address })} maxLength={200} />
);

const LinkField = ({ draft, set }: Omit<Fields, 'trip'>) => (
  <Field
    label="Link to the location"
    value={draft.link}
    onChangeText={(link) => {
      // A full Google Maps link already holds the name.
      const name = draft.title ? null : nameInLink(link);
      set(name ? { link, title: name } : { link });
    }}
    placeholder="Paste from Google Maps"
    autoCapitalize="none"
    autoCorrect={false}
    keyboardType="url"
    maxLength={2000}
  />
);

function StayFields({ trip, draft, set }: Fields) {
  return (
    <>
      <Field label="Hotel or place" required value={draft.title} onChangeText={(title) => set({ title })} maxLength={120} />
      <View style={styles.pair}>
        <View style={styles.flex}>
          <DateField label="Check in" value={draft.date} onChange={(date) => set({ date })} openAt={trip.startDate} optional />
        </View>
        <View style={styles.flex}>
          <DateField label="Check out" value={draft.endDate} onChange={(endDate) => set({ endDate })} openAt={draft.date ?? trip.startDate} optional />
        </View>
      </View>
    </>
  );
}

function StayDetails({ draft, set }: Omit<Fields, 'trip'>) {
  return (
    <>
      <AddressField draft={draft} set={set} />
      <LinkField draft={draft} set={set} />
      <View style={styles.pair}>
        <View style={styles.flex}>
          <TimeField label="Check in from" value={draft.time} onChange={(time) => set({ time })} />
        </View>
        <View style={styles.flex}>
          <TimeField label="Check out until" value={draft.endTime} onChange={(endTime) => set({ endTime })} />
        </View>
      </View>
      <Field label="Room" value={draft.room} onChangeText={(room) => set({ room })} maxLength={60} />
    </>
  );
}

function ActivityFields({ trip, draft, set, chooseType }: Fields & { chooseType: boolean }) {
  return (
    <>
      <Field label="Name" required value={draft.title} onChangeText={(title) => set({ title })} maxLength={120} />
      <LinkField draft={draft} set={set} />
      {chooseType && (
        <Labelled label="Kind">
          <Choice options={ACTIVITY_OPTIONS} value={draft.type} onChange={(type) => set({ type })} />
        </Labelled>
      )}
      <View style={styles.pair}>
        <View style={styles.date}>
          <DateField label="Day" value={draft.date} onChange={(date) => set({ date })} openAt={trip.startDate} optional />
        </View>
        <View style={styles.flex}>
          <TimeField label="Time" value={draft.time} onChange={(time) => set({ time })} />
        </View>
      </View>
    </>
  );
}

function ExpenseFields({ trip, draft, set }: Fields) {
  const ride = draft.category === 'transport';
  // A route says what the money was for just as well.
  const named = ride && draft.origin !== '' && draft.destination !== '';
  const place = { transport: 'Transport', stay: 'Stay', food: 'Activities', activities: 'Activities', shopping: null, other: null }[draft.category];
  return (
    <>
      <PriceField trip={trip} cost={draft} onChange={set} big />
      <Labelled label="Category">
        <Choice options={CATEGORY_OPTIONS} value={draft.category} onChange={(category) => set({ category })} />
      </Labelled>
      {ride && (
        <>
          <Labelled label="Kind of transport">
            <Choice options={MODE_OPTIONS} value={draft.mode} onChange={(mode) => set({ mode })} tint={(m) => MODES[m].tint} />
          </Labelled>
          <FromTo draft={draft} set={set} />
        </>
      )}
      <Field label="What for" required={!named} value={draft.title} onChangeText={(title) => set({ title })} maxLength={120} />
      {place && (
        <Type as="small" tint={color.muted}>
          This also appears in {place}, where you can add details later.
        </Type>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  date: { flex: 1.5 },
  pair: { flexDirection: 'row', gap: 12, alignItems: 'flex-end' },
});
