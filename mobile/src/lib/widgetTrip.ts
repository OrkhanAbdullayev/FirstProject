import { addDays, formatRange } from './dates';
import { tripToAddTo } from './plan';
import type { TripSummary } from './types';
import type { WidgetTrip } from './widget';

/** What the widget says on a day, or on the day after it. */
export function widgetTrip(trips: TripSummary[], date: string, dayAfter = false): WidgetTrip {
  const trip = tripToAddTo(trips, dayAfter ? addDays(date, 1) : date);
  return trip
    ? { name: trip.name, dates: formatRange(trip.startDate, trip.endDate) }
    : { name: 'Tripboard', dates: 'Plan your next trip' };
}
