import type { IconName } from '@/components/ui';
import type { Category, Mode, Role } from '@/lib/types';
import { color } from '@/theme';

export const MODES: Record<Mode, { label: string; icon: IconName; tint: string; carrier: string; number: string }> = {
  plane: { label: 'Plane', icon: 'airplane', tint: color.plane, carrier: 'Airline', number: 'Flight number' },
  train: { label: 'Train', icon: 'train', tint: color.train, carrier: 'Railway', number: 'Train number' },
  bus: { label: 'Bus', icon: 'bus', tint: color.bus, carrier: 'Bus company', number: 'Bus number' },
};

export const CATEGORIES: Record<Category, { label: string; icon: IconName }> = {
  transport: { label: 'Transport', icon: 'train-car' },
  stay: { label: 'Stay', icon: 'bed' },
  food: { label: 'Food', icon: 'silverware-fork-knife' },
  activities: { label: 'Activities', icon: 'ticket' },
  shopping: { label: 'Shopping', icon: 'shopping' },
  other: { label: 'Other', icon: 'dots-horizontal' },
};

export const ROLES: Record<Role, string> = { owner: 'Trip owner', editor: 'Can edit', viewer: 'Can view' };
export const SHARE_ROLES = [
  { value: 'editor', label: 'Can edit' },
  { value: 'viewer', label: 'Can view' },
] as const;
