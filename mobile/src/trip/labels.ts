import type { IconName } from '@/components/ui';
import type { Category } from '@/lib/plan';
import type { ActivityType, CarUse, Item, Mode, Role, RouteType } from '@/lib/types';
import { color } from '@/theme';

interface ModeLabels {
  label: string;
  icon: IconName;
  tint: string;
  carrier: string;
  number: string;
}

export const MODES: Record<Mode, ModeLabels> = {
  plane: { label: 'Plane', icon: 'airplane', tint: color.plane, carrier: 'Airline', number: 'Flight number' },
  train: { label: 'Train', icon: 'train', tint: color.train, carrier: 'Railway', number: 'Train number' },
  bus: { label: 'Bus', icon: 'bus', tint: color.bus, carrier: 'Bus company', number: 'Bus number' },
  ferry: { label: 'Ferry', icon: 'ferry', tint: color.ferry, carrier: 'Ferry company', number: 'Ferry number' },
  car: { label: 'Car', icon: 'car', tint: color.car, carrier: 'Company', number: 'Plate or booking number' },
  other: { label: 'Other', icon: 'dots-horizontal', tint: color.muted, carrier: 'Company', number: 'Number' },
};

export const CAR_USES: Record<CarUse, string> = { rental: 'Rental', taxi: 'Taxi', personal: 'Own car' };

export const ROUTES: Record<RouteType, { label: string; hint: string }> = {
  direct: { label: 'Direct', hint: '' },
  transit: { label: 'Transit', hint: 'It stops on the way and you stay on board.' },
  connecting: { label: 'Connecting', hint: 'You change on the way.' },
};

export const ACTIVITIES: Record<ActivityType, { label: string; icon: IconName }> = {
  sight: { label: 'Sight', icon: 'map-marker-star' },
  meal: { label: 'Meal', icon: 'silverware-fork-knife' },
  museum: { label: 'Museum', icon: 'bank' },
  tour: { label: 'Tour', icon: 'walk' },
  event: { label: 'Event', icon: 'ticket' },
  nature: { label: 'Nature', icon: 'pine-tree' },
  nightlife: { label: 'Nightlife', icon: 'glass-cocktail' },
  other: { label: 'Other', icon: 'dots-horizontal' },
};

export const CATEGORIES: Record<Category, { label: string; icon: IconName }> = {
  transport: { label: 'Transport', icon: 'train-car' },
  stay: { label: 'Stay', icon: 'bed' },
  food: { label: 'Food', icon: 'silverware-fork-knife' },
  activities: { label: 'Activities', icon: 'map-marker-star' },
  shopping: { label: 'Shopping', icon: 'shopping' },
  other: { label: 'Other', icon: 'dots-horizontal' },
};

export function iconOf(item: Item): IconName {
  if (item.kind === 'transport') return MODES[item.mode].icon;
  if (item.kind === 'activity') return ACTIVITIES[item.type].icon;
  return item.kind === 'stay' ? 'bed' : CATEGORIES[item.category].icon;
}

export const ROLES: Record<Role, string> = {
  owner: 'Trip owner',
  editor: 'Can edit',
  contributor: 'Can add',
  viewer: 'Can view',
};
export const SHARE_ROLES = [
  { value: 'viewer', label: 'Can view', hint: 'Sees everything and changes nothing.' },
  { value: 'contributor', label: 'Can add', hint: 'Adds things, and changes only what they added.' },
  { value: 'editor', label: 'Can edit', hint: 'Adds and changes everything on the trip.' },
] as const;

/** Turns a table of labels into the options of a Choice. */
export const optionsOf = <T extends string>(table: Record<T, { label: string; icon?: IconName }>) =>
  (Object.keys(table) as T[]).map((value) => ({ value, label: table[value].label, icon: table[value].icon }));
