import { requireOptionalNativeModule } from 'expo';
import { today } from './dates';
import type { TripSummary } from './types';
import { widgetTrip } from './widgetTrip';

export function updateWidget(trips: TripSummary[]) {
  // Expo Go has no widgets.
  if (!requireOptionalNativeModule('ExpoWidgets')) return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Loading it without the native part fails.
  const { default: widget } = require('../widget/TripWidget') as typeof import('../widget/TripWidget.ios');
  const now = today();
  // The widget moves on by itself on the day after a trip ends.
  const ends = [...new Set(trips.map((t) => t.endDate).filter((end) => end >= now))].sort();
  widget.updateTimeline([
    { date: new Date(), props: widgetTrip(trips, now) },
    ...ends.map((end) => {
      const [year, month, day] = end.split('-').map(Number) as [number, number, number];
      return { date: new Date(year, month - 1, day + 1), props: widgetTrip(trips, end, true) };
    }),
  ]);
}
