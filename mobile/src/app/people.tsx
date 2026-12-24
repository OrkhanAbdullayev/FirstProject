import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { BackButton, Button, ErrorNote, Field, IconButton, LinkRow, Pending, SignHeader, Type } from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { useAction, usePeople } from '@/lib/queries';
import { color } from '@/theme';

/** The people someone travels with, ready to add to any trip. */
export default function PeopleScreen() {
  const { data, error, refetch } = usePeople();
  const { bottom } = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const request = useAction(() => api('POST', '/people/requests', { email }));
  const cancel = useAction((id: string) => api('DELETE', `/people/requests/${id}`));
  const stop = useAction((id: string) => api('DELETE', `/me/shared-with/${id}`));

  async function send() {
    if (await request.run()) setEmail('');
  }

  return (
    <View style={styles.screen}>
      <SignHeader left={<BackButton />}>
        <Type as="title">My passengers</Type>
      </SignHeader>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 32 }]}>
        {!data ? (
          <Pending error={error?.message ?? null} onRetry={() => void refetch()} />
        ) : (
          <>
            {data.people.length === 0 && (
              <Type tint={color.muted}>Save the people you travel with once, then add them to any trip.</Type>
            )}
            {data.people.map((person) => (
              <LinkRow
                key={person.id}
                person={person}
                label={person.name}
                hint={person.userId ? 'Uses Tripboard' : 'Filled in by you'}
                onPress={() => router.push({ pathname: '/person', params: { id: person.id } })}
              />
            ))}
            {data.fellows.length > 0 && (
              <View style={styles.card}>
                <Type as="heading">Invited you to their trips</Type>
                {data.fellows.map((fellow) => (
                  <View key={fellow.id} style={styles.row}>
                    <Avatar person={fellow} size={38} />
                    <Type as="strong" style={styles.flex}>
                      {fellow.name}
                    </Type>
                  </View>
                ))}
                <Type as="small" tint={color.muted}>
                  You can add them to your trips. To see their travel details, send them a request below.
                </Type>
              </View>
            )}
            <Button label="Fill in a passenger" icon="account-plus" onPress={() => router.push('/person')} />

            <View style={styles.card}>
              <Type as="heading">Connect someone who uses Tripboard</Type>
              <Type tint={color.muted}>
                They get a request in their app. Once they agree, you see the travel details they keep up to date.
              </Type>
              <Field
                label="Their email"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                onSubmitEditing={() => void send()}
              />
              <ErrorNote message={request.error ?? cancel.error} />
              <Button label="Send request" kind="plain" busy={request.busy} onPress={() => void send()} />
              {data.sentRequests.map((sent) => (
                <View key={sent.id} style={styles.row}>
                  <View style={styles.flex}>
                    <Type as="strong">{sent.email}</Type>
                    <Type as="small" tint={color.muted}>
                      Waiting for an answer
                    </Type>
                  </View>
                  <IconButton name="close" label={`Cancel request to ${sent.email}`} onPress={() => void cancel.run(sent.id)} />
                </View>
              ))}
            </View>

            {data.sharedWith.length > 0 && (
              <View style={styles.card}>
                <Type as="heading">Who can see your travel details</Type>
                {data.sharedWith.map(({ id, name }) => (
                  <View key={id} style={styles.row}>
                    <Type as="strong" style={styles.flex}>
                      {name}
                    </Type>
                    <Button
                      label="Stop sharing"
                      kind="danger"
                      onPress={() =>
                        confirm(`Stop sharing with ${name}?`, 'They will no longer see your phone, email and passport.', 'Stop', () => void stop.run(id))
                      }
                    />
                  </View>
                ))}
                <ErrorNote message={stop.error} />
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: color.floor },
  content: { padding: 16, gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
  card: { gap: 14, padding: 16, borderRadius: 8, backgroundColor: color.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
