import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import type { ActivityType, Kind, Trip } from '@/lib/types';
import { ItemForm } from '@/trip/ItemForm';
import { TripLoader } from '@/trip/TripLoader';

export default function ItemScreen() {
  return <TripLoader title="Loading">{(trip) => <Loaded trip={trip} />}</TripLoader>;
}

function Loaded({ trip }: { trip: Trip }) {
  const params = useLocalSearchParams<{ itemId?: string; kind?: Kind; type?: ActivityType; day?: string }>();
  // Read once, so that a refresh in the background does not disturb the form.
  const [item] = useState(() => trip.items.find((i) => i.id === params.itemId));
  return (
    <ItemForm
      trip={trip}
      item={item}
      kind={item?.kind ?? params.kind ?? 'activity'}
      type={params.type ?? 'sight'}
      day={params.day ?? null}
    />
  );
}
