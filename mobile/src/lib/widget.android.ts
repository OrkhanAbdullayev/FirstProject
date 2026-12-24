import { requireOptionalNativeModule } from 'expo';
import { today } from './dates';
import type { TripSummary } from './types';
import { widgetTrip } from './widgetTrip';

export function updateWidget(trips: TripSummary[]) {
  // Expo Go has no widgets.
  if (!requireOptionalNativeModule('ExpoWidgets')) return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Loading it without the native part fails.
  const { default: widget } = require('../widget/TripWidget') as typeof import('../widget/TripWidget.android');
  widget.updateSnapshot(widgetTrip(trips, today()));
}
