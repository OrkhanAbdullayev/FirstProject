import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { FileRow } from '@/components/Files';
import { AvatarStack } from '@/components/Avatar';
import { Choice, Empty, Icon, Type, type Option } from '@/components/ui';
import { formatDate } from '@/lib/dates';
import { saveOffline } from '@/lib/files';
import { canAdd, titleOf } from '@/lib/plan';
import type { Kind } from '@/lib/types';
import { color } from '@/theme';
import { iconOf } from './labels';
import { peopleOf, type TabProps } from './shared';

const KINDS: { value: Kind; label: string }[] = [
  { value: 'transport', label: 'Transport' },
  { value: 'stay', label: 'Stay' },
  { value: 'activity', label: 'Activities' },
  { value: 'expense', label: 'Other' },
];

/** Every file attached anywhere in the trip. */
export function TicketsTab({ trip }: TabProps) {
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [person, setPerson] = useState('all');
  const all = trip.items.filter((item) => item.files.length > 0);
  const kinds = KINDS.filter((k) => all.some((item) => item.kind === k.value));
  const shown = all.filter(
    (item) =>
      (kind === 'all' || item.kind === kind) &&
      (person === 'all' || item.passengerIds.length === 0 || item.passengerIds.includes(person)),
  );

  // Keep copies on the phone. A failure is fine: opening the file tries again.
  const files = all.flatMap((item) => item.files);
  const ids = files.map((f) => f.id).join();
  useEffect(() => {
    void (async () => {
      for (const file of files) await saveOffline(trip.id, file).catch(() => {});
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ids` stands for `files`.
  }, [trip.id, ids]);

  return (
    <>
      {all.length === 0 && (
        <Empty
          icon="ticket-confirmation-outline"
          title="No tickets attached yet"
          hint={canAdd(trip) ? 'Attach a photo or PDF to any transport, stay, activity or expense and it is collected here.' : 'Tickets for this trip will show here.'}
        />
      )}
      {kinds.length > 1 && (
        <Filter options={[{ value: 'all' as const, label: `All (${all.length})` }, ...kinds]} value={kind} onChange={setKind} />
      )}
      {all.length > 0 && trip.passengers.length > 1 && (
        <Filter
          options={[{ value: 'all', label: 'Everyone' }, ...trip.passengers.map((p) => ({ value: p.id, label: p.name, person: p }))]}
          value={person}
          onChange={setPerson}
        />
      )}
      {all.length > 0 && shown.length === 0 && <Type tint={color.muted}>No tickets match.</Type>}
      {shown.map((item) => (
        <View key={item.id} style={styles.card}>
          <View style={styles.head}>
            <Icon name={iconOf(item)} />
            <View style={styles.flex}>
              <Type as="heading">{titleOf(item)}</Type>
              <Type as="small" tint={color.muted}>
                {[item.date && formatDate(item.date), item.time].filter(Boolean).join(', ')}
              </Type>
            </View>
            <AvatarStack people={peopleOf(trip, item)} />
          </View>
          {item.files.map((file) => (
            <FileRow key={file.id} tripId={trip.id} file={file} />
          ))}
        </View>
      ))}
    </>
  );
}

export function Filter<T extends string>(props: { options: Option<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filter}>
      <Choice {...props} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  filter: { flexGrow: 0 },
  card: { paddingTop: 14, paddingBottom: 4, borderRadius: 8, backgroundColor: color.card },
  head: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, marginBottom: 4 },
});
