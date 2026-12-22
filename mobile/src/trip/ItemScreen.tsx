import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { Button, ErrorNote, FormScreen, goBack, Pending } from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { useAction, useTrip } from '@/lib/queries';
import type { Trip } from '@/lib/types';

/** Loads the trip a form belongs to; the form itself then keeps its own state. */
export function TripLoader({ title, children }: { title: string; children: (trip: Trip) => ReactNode }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, refetch } = useTrip(id);
  if (data) return children(data);
  return (
    <FormScreen title={title}>
      <Pending error={error?.message ?? null} onRetry={() => void refetch()} />
    </FormScreen>
  );
}

/** Saving and deleting shared by the ticket, place and expense forms. */
export function useItem<Input extends object>(tripId: string, kind: 'tickets' | 'places' | 'expenses', itemId?: string) {
  const path = `/trips/${tripId}/${kind}`;
  const save = useAction((input: Input) =>
    itemId ? api('PUT', `${path}/${itemId}`, input) : api('POST', path, input),
  );
  const remove = useAction(() => api('DELETE', `${path}/${itemId}`));
  return {
    save: async (input: Input) => {
      if (await save.run(input)) goBack();
    },
    remove: async () => {
      if (await remove.run()) goBack();
    },
    saving: save.busy,
    removing: remove.busy,
    error: save.error ?? remove.error,
  };
}

export function ItemActions({
  item,
  problem,
  noun,
  isNew,
  onSave,
}: {
  item: { remove: () => Promise<void>; saving: boolean; removing: boolean; error: string | null };
  problem: string | null;
  noun: string;
  isNew: boolean;
  onSave: () => void;
}) {
  return (
    <>
      <ErrorNote message={problem ?? item.error} />
      <Button label={isNew ? `Add ${noun}` : `Save ${noun}`} busy={item.saving} onPress={onSave} />
      {!isNew && (
        <Button
          label={`Delete ${noun}`}
          kind="danger"
          busy={item.removing}
          onPress={() =>
            confirm(`Delete this ${noun}?`, 'It will disappear for everyone on the trip.', 'Delete', () => void item.remove())
          }
        />
      )}
    </>
  );
}
