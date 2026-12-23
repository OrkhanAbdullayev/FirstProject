import { Button, Empty, Type } from '@/components/ui';
import { ActivityRow, addItem, type TabProps } from './shared';

export function ActivitiesTab({ trip, canEdit }: TabProps) {
  const items = trip.items.filter((i) => i.kind === 'activity');
  return (
    <>
      {items.length === 0 && (
        <Empty
          icon="map-marker-star"
          title="No activities yet"
          hint={canEdit ? 'Add places to see, restaurants, museums and tours. You can choose a day now or later.' : 'Activities for this trip will show here.'}
        />
      )}
      {canEdit && <Button label="Add activity" icon="plus" onPress={() => addItem(trip, 'activity')} />}
      {items.length > 0 && (
        <Type as="heading">
          {items.filter((i) => i.done).length} of {items.length} done
        </Type>
      )}
      {items.map((item) => (
        <ActivityRow key={item.id} item={item} trip={trip} canEdit={canEdit} showDay />
      ))}
    </>
  );
}
