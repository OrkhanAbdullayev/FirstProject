import { router } from 'expo-router';
import { useState } from 'react';
import { FormScreen, Labelled, MultiChoice } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, usePeople } from '@/lib/queries';
import type { TripInput } from '@/lib/types';
import { TripForm } from '@/trip/TripForm';

export default function NewTrip() {
  const { data } = usePeople();
  const [chosen, setChosen] = useState<string[]>([]);
  const create = useAction(async (input: TripInput) => {
    const { id } = await api<{ id: string }>('POST', '/trips', {
      ...input,
      personIds: data?.people.map((p) => p.id).filter((id) => chosen.includes(id)) ?? [],
      userIds: data?.fellows.map((f) => f.id).filter((id) => chosen.includes(id)) ?? [],
    });
    router.replace({ pathname: '/trip/[id]', params: { id } });
  });
  const people = data ? [...data.people, ...data.fellows] : [];
  return (
    <FormScreen title="New trip">
      <TripForm people={chosen.length + 1} submitLabel="Create trip" busy={create.busy} error={create.error} onSubmit={(input) => void create.run(input)}>
        {people.length > 0 && (
          <Labelled label="Who is coming with you">
            <MultiChoice options={people.map((p) => ({ value: p.id, label: p.name, person: p }))} value={chosen} onChange={setChosen} />
          </Labelled>
        )}
      </TripForm>
    </FormScreen>
  );
}
