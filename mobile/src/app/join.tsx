import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, ErrorNote, Field, FormScreen, Type } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction } from '@/lib/queries';
import { color, font } from '@/theme';

/** Also opened by links such as tripboard://join?code=ABCD2345 */
export default function Join() {
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState(params.code ?? '');
  const join = useAction(async () => {
    const { tripId } = await api<{ tripId: string }>('POST', '/join', { code });
    router.replace({ pathname: '/trip/[id]', params: { id: tripId } });
  });
  return (
    <FormScreen title="Join a trip">
      <Type tint={color.muted}>Enter the code your friend sent you. You will see their plan and any changes they make.</Type>
      <Field
        label="Trip code"
        value={code}
        onChangeText={setCode}
        placeholder="ABCD-2345"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={12}
        onSubmitEditing={() => void join.run()}
        style={{ fontFamily: font.signBold, fontSize: 30, letterSpacing: 3, height: 64 }}
      />
      <ErrorNote message={join.error} />
      <Button label="Join trip" busy={join.busy} onPress={() => void join.run()} />
    </FormScreen>
  );
}
