import { Image, StyleSheet, View } from 'react-native';
import { avatarSource } from '@/lib/api';
import { color, font } from '@/theme';
import { Type } from './ui';

type Person = { name: string; avatar: string | null };

const TINTS = [color.plane, color.train, color.bus, color.ferry, color.car, '#A21B5C'];

/** The same person gets the same colour everywhere. */
function tintOf(name: string) {
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + letter.codePointAt(0)!) % 9973;
  return TINTS[sum % TINTS.length]!;
}

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter((_, i, words) => i === 0 || i === words.length - 1)
    .map((word) => [...word][0]!.toUpperCase())
    .join('');

/** Someone's photo, or their initials. Decorative: the name has to be next to it or in a label. */
export function Avatar({ person, uri, size = 32 }: { person: Person; uri?: string | null; size?: number }) {
  const round = { width: size, height: size, borderRadius: size / 2 };
  const source = uri ? { uri } : person.avatar ? avatarSource(person.avatar) : null;
  return (
    <View
      style={[styles.avatar, round, { backgroundColor: tintOf(person.name) }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden>
      <Type tint="#FFFFFF" style={{ fontFamily: font.bold, fontSize: size * 0.4, lineHeight: size * 0.52 }}>
        {initials(person.name || '?')}
      </Type>
      {source && <Image source={source} style={[StyleSheet.absoluteFill, round]} />}
    </View>
  );
}

/** Up to three overlapping avatars and how many people there are. */
export function AvatarStack({
  people,
  size = 24,
  ring = color.card,
  tint = color.muted,
}: {
  people: (Person & { id: string })[];
  size?: number;
  /** The colour behind the avatars. */
  ring?: string;
  tint?: string;
}) {
  if (people.length === 0) return null;
  return (
    <View style={styles.stack} accessible accessibilityLabel={people.map((p) => p.name).join(', ')}>
      {people.slice(0, 3).map((person, i) => (
        <View key={person.id} style={[styles.ring, { borderColor: ring, marginLeft: i === 0 ? -2 : -size / 3 }]}>
          <Avatar person={person} size={size} />
        </View>
      ))}
      <Type as="small" tint={tint} style={styles.count}>
        {people.length === 1 ? people[0]!.name : people.length}
      </Type>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  stack: { flexDirection: 'row', alignItems: 'center' },
  ring: { borderWidth: 2, borderRadius: 100 },
  count: { marginLeft: 5 },
});
