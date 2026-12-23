import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { FormScreen, Pending } from '@/components/ui';
import { useTrip } from '@/lib/queries';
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
