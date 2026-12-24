import type { TripSummary } from './types';

/** What the home screen widget shows. */
export interface WidgetTrip {
  name: string;
  dates: string;
}

/** Shows the trip to add to in the widget. There is no widget in a browser. */
export function updateWidget(_trips: TripSummary[]) {}
