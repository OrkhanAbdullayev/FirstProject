import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CURRENCIES } from '@/data/currencies';
import { COUNTRIES } from '@/data/countries';
import { countryName, flag } from '@/lib/geo';
import { useGeoSearch } from '@/lib/queries';
import type { Destination, GeoResult } from '@/lib/types';
import { color, font } from '@/theme';
import { IconButton, PickField, SignHeader, Type } from './ui';

interface Row {
  key: string;
  label: string;
  detail?: string;
  lead?: string;
}

function SearchSheet({
  title,
  placeholder,
  query,
  onQuery,
  rows,
  busy = false,
  note,
  onPick,
  onClose,
}: {
  title: string;
  placeholder: string;
  query: string;
  onQuery: (text: string) => void;
  rows: Row[];
  busy?: boolean;
  note?: string | null;
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      {/* A modal is its own window, so it measures its own safe area. */}
      <SafeAreaProvider>
        <View style={styles.screen}>
          <SignHeader left={<IconButton name="close" label="Close search" onPress={onClose} />}>
            <Type as="title">{title}</Type>
            <TextInput
              autoFocus
              accessibilityLabel={title}
              value={query}
              onChangeText={onQuery}
              placeholder={placeholder}
              placeholderTextColor="#767D8B"
              autoCorrect={false}
              style={styles.search}
            />
          </SignHeader>
          <Results rows={rows} onPick={onPick} busy={busy} note={note} />
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}

function Results({ rows, onPick, busy, note }: { rows: Row[]; onPick: (key: string) => void; busy: boolean; note?: string | null }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => row.key}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ paddingBottom: bottom + 24 }}
      ListHeaderComponent={
        <>
          {busy && <ActivityIndicator color={color.ink} style={styles.busy} />}
          {note && (
            <Type tint={color.muted} style={styles.note}>
              {note}
            </Type>
          )}
        </>
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => onPick(item.key)}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
          {item.lead && (
            <Type as="strong" style={styles.lead}>
              {item.lead}
            </Type>
          )}
          <View style={styles.flex}>
            <Type as="strong">{item.label}</Type>
            {item.detail && (
              <Type as="small" tint={color.muted}>
                {item.detail}
              </Type>
            )}
          </View>
        </Pressable>
      )}
    />
  );
}

/** Rows whose code or name contains the text, codes first. */
function filterRows(rows: Row[], query: string) {
  const text = query.trim().toLowerCase();
  if (!text) return rows;
  const starts = rows.filter((r) => r.key.toLowerCase().startsWith(text));
  return [...starts, ...rows.filter((r) => !starts.includes(r) && `${r.label} ${r.detail ?? ''}`.toLowerCase().includes(text))];
}

const CURRENCY_ROWS: Row[] = CURRENCIES.map(([code, name]) => ({ key: code, lead: code, label: name }));

export function CurrencyField({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const [query, setQuery] = useState<string | null>(null);
  const name = CURRENCY_ROWS.find((r) => r.key === value)?.label;
  return (
    <>
      <PickField label="Currency" icon="cash" value={`${value}  ${name ?? ''}`} placeholder="" onPress={() => setQuery('')} />
      {query !== null && (
        <SearchSheet
          title="Currency"
          placeholder="Search by name or code"
          query={query}
          onQuery={setQuery}
          rows={filterRows(CURRENCY_ROWS, query)}
          note={filterRows(CURRENCY_ROWS, query).length === 0 ? 'No currency matches.' : null}
          onClose={() => setQuery(null)}
          onPick={(code) => {
            onChange(code);
            setQuery(null);
          }}
        />
      )}
    </>
  );
}

const COUNTRY_ROWS: Row[] = Object.entries(COUNTRIES)
  .map(([code, name]) => ({ key: code, lead: flag(code), label: name }))
  .sort((a, b) => a.label.localeCompare(b.label));

export function CountryField({ label, value, onChange }: { label: string; value: string; onChange: (code: string) => void }) {
  const [query, setQuery] = useState<string | null>(null);
  return (
    <>
      <PickField
        label={label}
        icon="earth"
        value={value ? `${flag(value)}  ${countryName(value)}` : null}
        placeholder="Choose a country"
        onPress={() => setQuery('')}
      />
      {query !== null && (
        <SearchSheet
          title={label}
          placeholder="Search countries"
          query={query}
          onQuery={setQuery}
          rows={filterRows(COUNTRY_ROWS, query)}
          onClose={() => setQuery(null)}
          onPick={(code) => {
            onChange(code);
            setQuery(null);
          }}
        />
      )}
    </>
  );
}

const TYPED = 'typed';

/** Finds a city, country or airport on the server. */
export function GeoSearch({
  title,
  airports = false,
  allowTyped = true,
  onPick,
  onClose,
}: {
  title: string;
  airports?: boolean;
  /** Whether a place that is not in the list can be used as typed. */
  allowTyped?: boolean;
  onPick: (place: GeoResult | (Destination & { code: null })) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 200);
    return () => clearTimeout(timer);
  }, [text]);
  const { data = [], isFetching, isError } = useGeoSearch(query, airports);
  const typed = text.trim();
  const found = typed.length > 1 ? data : [];
  const rows: Row[] = found.map((r, i) => ({
    key: String(i),
    lead: flag(r.country),
    label: r.code ? `${r.name} (${r.code})` : r.name,
    detail: r.detail ? `${r.detail}, ${countryName(r.country)}` : countryName(r.country),
  }));
  if (allowTyped && typed && !isFetching) rows.push({ key: TYPED, label: `Use "${typed}"`, detail: 'Not in the list? Keep it as typed.' });

  return (
    <SearchSheet
      title={title}
      placeholder={airports ? 'City, airport or code' : 'City or country'}
      query={text}
      onQuery={setText}
      rows={rows}
      busy={isFetching}
      note={isError ? 'Search needs a connection.' : typed.length > 1 && !isFetching && found.length === 0 ? 'Nothing found.' : null}
      onClose={onClose}
      onPick={(key) => {
        onPick(key === TYPED ? { name: typed, country: null, lat: null, lng: null, code: null } : found[Number(key)]!);
        onClose();
      }}
    />
  );
}

/** Where a journey starts or ends, kept as text: "Baku (GYD)". */
export function PlaceField({
  label,
  value,
  airports,
  required = false,
  onChange,
}: {
  label: string;
  value: string;
  airports: boolean;
  required?: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PickField label={label} icon="magnify" value={value || null} placeholder="Search" required={required} onPress={() => setOpen(true)} />
      {open && (
        <GeoSearch
          title={label}
          airports={airports}
          onClose={() => setOpen(false)}
          onPick={(place) => onChange(place.code ? `${place.name} (${place.code})` : place.name)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: color.floor },
  search: {
    marginTop: 10,
    height: 50,
    borderRadius: 6,
    paddingHorizontal: 14,
    backgroundColor: color.card,
    fontFamily: font.medium,
    fontSize: 17,
    color: color.ink,
  },
  busy: { padding: 14 },
  note: { padding: 20 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: color.line,
    backgroundColor: color.card,
  },
  lead: { minWidth: 40 },
});
