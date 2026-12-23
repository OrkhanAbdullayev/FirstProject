import { router } from 'expo-router';
import { useState } from 'react';
import { FormScreen, Labelled, MultiChoice } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, usePeople } from '@/lib/queries';
import type { TripInput } from '@/lib/types';
import { TripForm } from '@/trip/TripForm';

export default function NewTrip() {
  const { data } = usePeople();
  const [personIds, setPersonIds] = useState<string[]>([]);
  const create = useAction(async (input: TripInput) => {
    const { id } = await api<{ id: string }>('POST', '/trips', { ...input, personIds });
    router.replace({ pathname: '/trip/[id]', params: { id } });
  });
  return (
    <FormScreen title="New trip">
      <TripForm submitLabel="Create trip" busy={create.busy} error={create.error} onSubmit={(input) => void create.run(input)}>
        {data && data.people.length > 0 && (
          <Labelled label="Who is coming with you">
            <MultiChoice options={data.people.map((p) => ({ value: p.id, label: p.name }))} value={personIds} onChange={setPersonIds} />
          </Labelled>
        )}
      </TripForm>
    </FormScreen>
  );
}
