import { useState } from 'react';
import { Button, Choice, ErrorNote, Field, Type } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction } from '@/lib/queries';
import type { ShareRole, Trip } from '@/lib/types';
import { color } from '@/theme';
import { SHARE_ROLES } from './labels';

/** Invites someone by email, as a new passenger or as one who is already on the list. */
export function InviteFields({ trip, passengerId = null, email: known = '' }: { trip: Trip; passengerId?: string | null; email?: string }) {
  const [email, setEmail] = useState(known);
  const [role, setRole] = useState<ShareRole>('editor');
  const invite = useAction(() => api('POST', `/trips/${trip.id}/invites`, { email, role, passengerId }));

  async function send() {
    if (await invite.run()) setEmail('');
  }

  return (
    <>
      <Field
        label="Their email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        onSubmitEditing={() => void send()}
      />
      <Choice<ShareRole> options={[...SHARE_ROLES]} value={role} onChange={setRole} />
      <Type as="small" tint={color.muted}>
        {SHARE_ROLES.find((r) => r.value === role)!.hint}
      </Type>
      <ErrorNote message={invite.error} />
      <Button label="Invite" icon="account-plus" busy={invite.busy} onPress={() => void send()} />
    </>
  );
}
