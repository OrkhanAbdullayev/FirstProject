import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ErrorNote, Field, Icon, Type } from '@/components/ui';
import { api, messageOf } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { User } from '@/lib/types';
import { color } from '@/theme';

export default function SignIn() {
  const { signIn } = useSession();
  const { top, bottom } = useSafeAreaInsets();
  const [isNew, setIsNew] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const body = isNew ? { name, email, password } : { email, password };
      await signIn(await api<{ token: string; user: User }>('POST', isNew ? '/auth/register' : '/auth/login', body));
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: top + 36, paddingBottom: bottom + 24 }]}>
        <View style={styles.modes}>
          {([['airplane', color.plane], ['train', color.train], ['bus', color.bus]] as const).map(([icon, tint]) => (
            <View key={icon} style={[styles.mode, { backgroundColor: tint }]}>
              <Icon name={icon} size={26} tint="#FFFFFF" />
            </View>
          ))}
        </View>
        <Type as="hero" style={styles.title}>
          Tripboard
        </Type>
        <Type style={styles.lead}>Tickets, places and spending for every trip, shared with the people coming along.</Type>

        <View style={styles.form}>
          {isNew && (
            <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" maxLength={60} />
          )}
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
          />
          <Field
            label={isNew ? 'Password (at least 8 characters)' : 'Password'}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete={isNew ? 'new-password' : 'current-password'}
            textContentType={isNew ? 'newPassword' : 'password'}
            onSubmitEditing={submit}
          />
          <ErrorNote message={error} />
          <Button label={isNew ? 'Create account' : 'Sign in'} onPress={submit} busy={busy} />
          <Button
            label={isNew ? 'I already have an account' : 'Create a new account'}
            kind="plain"
            onPress={() => {
              setIsNew(!isNew);
              setError(null);
            }}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.sign },
  content: { flexGrow: 1, paddingHorizontal: 20, width: '100%', maxWidth: 520, alignSelf: 'center' },
  modes: { flexDirection: 'row', gap: 8 },
  mode: { width: 48, height: 48, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 60, lineHeight: 72, marginTop: 20 },
  lead: { fontSize: 18, lineHeight: 25, maxWidth: 340 },
  form: { marginTop: 28, gap: 16, padding: 18, borderRadius: 10, backgroundColor: color.floor },
});
