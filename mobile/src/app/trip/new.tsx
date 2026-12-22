import { router } from 'expo-router';
import { FormScreen } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction } from '@/lib/queries';
import type { TripInput } from '@/lib/types';
import { TripForm } from '@/trip/TripForm';

export default function NewTrip() {
  const create = useAction(async (input: TripInput) => {
    const { id } = await api<{ id: string }>('POST', '/trips', input);
    router.replace({ pathname: '/trip/[id]', params: { id } });
  });
  return (
    <FormScreen title="New trip">
      <TripForm submitLabel="Create trip" busy={create.busy} error={create.error} onSubmit={(input) => void create.run(input)} />
    </FormScreen>
  );
}
