import { router } from 'expo-router';
import { Button, ErrorNote, FormScreen, goBack } from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { costOf } from '@/lib/plan';
import { useAction } from '@/lib/queries';
import type { Trip, TripInput } from '@/lib/types';
import { TripLoader } from '@/trip/TripLoader';
import { TripForm } from '@/trip/TripForm';

export default function EditTrip() {
  return <TripLoader title="Edit trip">{(trip) => <Edit trip={trip} />}</TripLoader>;
}

function Edit({ trip }: { trip: Trip }) {
  const save = useAction((input: TripInput) => api('PUT', `/trips/${trip.id}`, input));
  const remove = useAction(async () => {
    await api('DELETE', `/trips/${trip.id}`);
    router.dismissTo('/');
  });
  return (
    <FormScreen title="Edit trip">
      <TripForm
        initial={trip}
        people={trip.passengers.length}
        submitLabel="Save trip"
        currencyLocked={trip.items.some((item) => costOf(item) > 0)}
        busy={save.busy}
        error={save.error}
        onSubmit={async (input) => {
          if (await save.run(input)) goBack();
        }}
      />
      {trip.role === 'owner' && (
        <>
          <Button
            label="Delete trip"
            kind="danger"
            busy={remove.busy}
            onPress={() =>
              confirm(
                'Delete this trip?',
                'Its plan, tickets and expenses will be gone for everyone on it.',
                'Delete',
                () => void remove.run(),
              )
            }
          />
          <ErrorNote message={remove.error} />
        </>
      )}
    </FormScreen>
  );
}
