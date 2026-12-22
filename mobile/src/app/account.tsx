import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { BackButton, Button, ErrorNote, Field, SignHeader, Type } from '@/components/ui';
import { api, messageOf } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { useSession } from '@/lib/session';
import { color } from '@/theme';

export default function Account() {
  const { user, signOut } = useSession();
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/me/delete', { password });
      await signOut();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <SignHeader left={<BackButton />}>
        <Type as="title">{user?.name}</Type>
        <Type>{user?.email}</Type>
      </SignHeader>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Button label="Sign out" icon="logout" onPress={() => void signOut()} />
        {!deleting ? (
          <Button label="Delete account" kind="danger" onPress={() => setDeleting(true)} />
        ) : (
          <View style={styles.box}>
            <Type as="heading">Delete account</Type>
            <Type tint={color.muted}>
              This deletes your account and every trip you own, for you and for the friends on them. It cannot be undone.
            </Type>
            <Field
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="current-password"
            />
            <ErrorNote message={error} />
            <Button
              label="Delete my account"
              kind="danger"
              busy={busy}
              onPress={() =>
                confirm('Delete your account?', 'Your trips will be gone for everyone.', 'Delete', () => void remove())
              }
            />
            <Button label="Keep my account" kind="plain" onPress={() => setDeleting(false)} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.floor },
  content: { padding: 20, gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
  box: { gap: 14, padding: 16, borderRadius: 8, backgroundColor: color.card },
});
