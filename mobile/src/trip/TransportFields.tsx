import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DateField, TimeField } from '@/components/DateField';
import { Scanner } from '@/components/Scanner';
import { PlaceField } from '@/components/Search';
import { Button, Choice, ErrorNote, Field, IconButton, Labelled, Type } from '@/components/ui';
import { api, messageOf } from '@/lib/api';
import { matchPassenger, parseBoardingPass, type BoardingPass } from '@/lib/boardingPass';
import { today } from '@/lib/dates';
import { pickPhotos, scanPhoto } from '@/lib/files';
import type { CarUse, GeoResult, Trip } from '@/lib/types';
import { color } from '@/theme';
import type { Draft, SetDraft } from './ItemForm';
import { CAR_USES, MODES, optionsOf, ROUTES } from './labels';

const MODE_OPTIONS = optionsOf(MODES);
const ROUTE_OPTIONS = optionsOf(ROUTES);
const CAR_OPTIONS = (Object.keys(CAR_USES) as CarUse[]).map((value) => ({ value, label: CAR_USES[value] }));

interface Fields {
  draft: Draft;
  set: SetDraft;
}

export const FromTo = ({ draft, set, required = false }: Fields & { required?: boolean }) => (
  <View style={styles.pair}>
    <View style={styles.flex}>
      <PlaceField label="From" required={required} airports={draft.mode === 'plane'} value={draft.origin} onChange={(origin) => set({ origin })} />
    </View>
    <View style={styles.flex}>
      <PlaceField label="To" required={required} airports={draft.mode === 'plane'} value={draft.destination} onChange={(destination) => set({ destination })} />
    </View>
  </View>
);

/** What every journey has. */
export function TransportFields({ trip, draft, set }: { trip: Trip; draft: Draft; set: SetDraft }) {
  return (
    <>
      <Choice
        options={MODE_OPTIONS}
        value={draft.mode}
        onChange={(value) => set({ mode: value, carUse: value === 'car' ? (draft.carUse ?? 'rental') : null })}
        tint={(m) => MODES[m].tint}
      />
      {draft.mode === 'plane' && <ScanFlight trip={trip} draft={draft} set={set} />}
      {draft.mode === 'car' && <Choice options={CAR_OPTIONS} value={draft.carUse} onChange={(carUse) => set({ carUse })} />}

      <FromTo draft={draft} set={set} required />
      <View style={styles.pair}>
        <View style={styles.date}>
          <DateField label="Departure day" value={draft.date} onChange={(date) => set({ date })} openAt={trip.startDate} optional />
        </View>
        <View style={styles.flex}>
          <TimeField label="Departs" value={draft.time} onChange={(time) => set({ time })} />
        </View>
      </View>
      <View style={styles.pair}>
        <View style={styles.date}>
          <DateField
            label="Arrival day (if different)"
            value={draft.endDate}
            onChange={(endDate) => set({ endDate })}
            openAt={draft.date ?? trip.startDate}
            optional
          />
        </View>
        <View style={styles.flex}>
          <TimeField label="Arrives" value={draft.endTime} onChange={(endTime) => set({ endTime })} />
        </View>
      </View>

    </>
  );
}

/** What only some journeys have. */
export function TransportDetails({ draft, set }: Fields) {
  const mode = MODES[draft.mode];
  const setStop = (index: number, patch: Partial<Draft['stops'][number]>) =>
    set({ stops: draft.stops.map((s, i) => (i === index ? { ...s, ...patch } : s)) });
  const blankStop = { place: '', arrives: '', departs: '', number: '' };

  return (
    <>
      {draft.mode !== 'car' && (
        <Labelled label="Route">
          <Choice
            options={ROUTE_OPTIONS}
            value={draft.route}
            onChange={(route) =>
              set({ route, stops: route === 'direct' ? [] : draft.stops.length > 0 ? draft.stops : [blankStop] })
            }
          />
          {draft.route !== 'direct' && (
            <Type as="small" tint={color.muted}>
              {ROUTES[draft.route].hint}
            </Type>
          )}
          {draft.stops.map((stop, i) => (
            <View key={i} style={styles.stop}>
              <View style={styles.stopHead}>
                <Type as="heading" style={styles.flex}>
                  Stop {i + 1}
                </Type>
                <IconButton
                  name="close"
                  label={`Remove stop ${i + 1}`}
                  onPress={() => {
                    const stops = draft.stops.filter((_, j) => j !== i);
                    set({ stops, route: stops.length > 0 ? draft.route : 'direct' });
                  }}
                />
              </View>
              <PlaceField label="Where" airports={draft.mode === 'plane'} value={stop.place} onChange={(place) => setStop(i, { place })} />
              <View style={styles.pair}>
                <View style={styles.flex}>
                  <TimeField label={`Arrives (stop ${i + 1})`} value={stop.arrives} onChange={(arrives) => setStop(i, { arrives })} />
                </View>
                <View style={styles.flex}>
                  <TimeField label={`Departs (stop ${i + 1})`} value={stop.departs} onChange={(departs) => setStop(i, { departs })} />
                </View>
              </View>
              {draft.route === 'connecting' && (
                <Field
                  label={`Next ${mode.number.toLowerCase()}`}
                  value={stop.number}
                  onChangeText={(number) => setStop(i, { number })}
                  autoCapitalize="characters"
                  maxLength={30}
                />
              )}
            </View>
          ))}
          {draft.route !== 'direct' && draft.stops.length < 10 && (
            <Button label="Add another stop" icon="plus" kind="plain" onPress={() => set({ stops: [...draft.stops, blankStop] })} />
          )}
        </Labelled>
      )}

      {draft.carUse !== 'personal' && (
        <Field label={mode.carrier} value={draft.carrier} onChangeText={(carrier) => set({ carrier })} maxLength={80} />
      )}
      <View style={styles.pair}>
        <View style={styles.flex}>
          <Field label={mode.number} value={draft.number} onChangeText={(number) => set({ number })} autoCapitalize="characters" maxLength={30} />
        </View>
        {draft.mode !== 'car' && (
          <View style={styles.flex}>
            <Field label="Seats" value={draft.seat} onChangeText={(seat) => set({ seat })} autoCapitalize="characters" maxLength={60} />
          </View>
        )}
      </View>
    </>
  );
}

const placeText = (code: string, airports: GeoResult[]) => {
  const airport = airports.find((a) => a.code === code);
  return airport ? `${airport.name} (${code})` : code;
};

/** Fills the form from the barcode of a boarding pass. */
function ScanFlight({ trip, draft, set }: { trip: Trip; draft: Draft; set: SetDraft }) {
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filled, setFilled] = useState(false);

  async function fill(pass: BoardingPass) {
    const codes = [...new Set(pass.legs.flatMap((leg) => [leg.from, leg.to]))];
    // Without a connection the airport codes are still useful on their own.
    const { results } = await api<{ results: GeoResult[] }>('GET', `/geo/airports?codes=${codes.join()}`).catch(() => ({
      results: [],
    }));
    const [first, ...rest] = pass.legs;
    const last = pass.legs.at(-1)!;
    const passenger = matchPassenger(pass.name, trip.passengers);
    set({
      origin: placeText(first!.from, results),
      destination: placeText(last.to, results),
      date: first!.date,
      endDate: last.date === first!.date ? null : last.date,
      number: first!.number,
      seat: pass.legs.map((leg) => leg.seat).filter(Boolean).join(', '),
      bookingRef: pass.bookingRef,
      route: rest.length > 0 ? 'connecting' : 'direct',
      stops: rest.map((leg) => ({ place: placeText(leg.from, results), arrives: '', departs: '', number: leg.number })),
      passengerIds: passenger ? [passenger.id] : draft.passengerIds,
      showMore: true,
    });
    setFilled(true);
  }

  async function importPhoto() {
    setError(null);
    setFilled(false);
    try {
      const [photo] = await pickPhotos();
      if (!photo) return;
      setBusy(true);
      const pass = (await scanPhoto(photo)).map((code) => parseBoardingPass(code, today())).find((p) => p !== null);
      if (!pass) throw new Error('No boarding pass barcode was found in this photo. Try a sharper one, cropped to the barcode.');
      await fill(pass);
      // The boarding pass is a ticket too, so keep it with the flight.
      set({ added: [...draft.added, photo] });
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.scan}>
      <Type as="heading">Have a boarding pass?</Type>
      <View style={styles.pair}>
        <Button label="Scan" icon="barcode-scan" kind="sign" style={styles.flex} onPress={() => setScanning(true)} />
        <Button label="From photo" icon="image-search" kind="plain" style={styles.flex} busy={busy} onPress={() => void importPhoto()} />
      </View>
      {filled && <Type as="small">Filled in from your boarding pass. Add the times yourself, because the barcode does not hold them.</Type>}
      <ErrorNote message={error} />
      {scanning && (
        <Scanner
          onClose={() => setScanning(false)}
          onCode={(text) => {
            const pass = parseBoardingPass(text, today());
            if (pass) void fill(pass);
            return pass !== null;
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  date: { flex: 1.5 },
  pair: { flexDirection: 'row', gap: 12, alignItems: 'flex-end' },
  stop: { gap: 12, padding: 14, borderRadius: 8, borderWidth: 1, borderColor: color.line },
  stopHead: { flexDirection: 'row', alignItems: 'center' },
  scan: { gap: 10, padding: 14, borderRadius: 8, backgroundColor: color.card },
});
