import { addDays, daysBetween } from './dates.ts';
import type { Activity, Item, ItemInput, Stay, Transport, Trip } from './types.ts';

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export type Category = 'transport' | 'stay' | 'food' | 'activities' | 'shopping' | 'other';

export function categoryOf(item: ItemInput): Category {
  if (item.kind === 'activity') return item.type === 'meal' ? 'food' : 'activities';
  return item.kind === 'expense' ? item.category : item.kind;
}

export function titleOf(item: ItemInput) {
  if (item.kind === 'transport' && item.origin && item.destination) return `${item.origin} to ${item.destination}`;
  return item.title;
}

/** The price together with luggage, seats and other extra costs. */
export const costOf = (item: Pick<Item, 'price' | 'extras'>) =>
  (item.price ?? 0) + item.extras.reduce((sum, extra) => sum + extra.amount, 0);

export type PlanStop =
  | { kind: 'departure' | 'arrival'; time: string | null; item: Transport }
  | { kind: 'check-in' | 'check-out'; time: string | null; item: Stay }
  | { kind: 'activity'; time: string | null; item: Activity };

export interface PlanDay {
  date: string;
  /** Counted from 1, or null for a day outside the trip dates. */
  number: number | null;
  stops: PlanStop[];
  /** Where people sleep that night. */
  nights: Stay[];
}

/**
 * One entry per day of the trip, plus any day outside it that has something
 * on it, so moving the trip dates never hides anything.
 */
export function buildPlan(trip: Pick<Trip, 'startDate' | 'endDate' | 'items'>): PlanDay[] {
  const days = new Map<string, PlanStop[]>();
  const length = daysBetween(trip.startDate, trip.endDate) + 1;
  for (let i = 0; i < length; i++) days.set(addDays(trip.startDate, i), []);
  const add = (date: string, stop: PlanStop) => days.set(date, [...(days.get(date) ?? []), stop]);

  for (const item of trip.items) {
    if (item.kind === 'expense' || !item.date) continue;
    if (item.kind === 'activity') {
      add(item.date, { kind: 'activity', time: item.time, item });
    } else if (item.kind === 'stay') {
      add(item.date, { kind: 'check-in', time: item.time, item });
      if (item.endDate) add(item.endDate, { kind: 'check-out', time: item.endTime, item });
    } else {
      add(item.date, { kind: 'departure', time: item.time, item });
      // Same-day arrivals are already shown on the departure.
      if (item.endDate && item.endDate !== item.date) {
        add(item.endDate, { kind: 'arrival', time: item.endTime, item });
      }
    }
  }

  return [...days]
    .sort(([a], [b]) => compare(a, b))
    .map(([date, stops]) => ({
      date,
      number: date >= trip.startDate && date <= trip.endDate ? daysBetween(trip.startDate, date) + 1 : null,
      // What has no time goes last.
      stops: stops.sort((a, b) => compare(a.time ?? '99:99', b.time ?? '99:99')),
      nights: staysOn(trip.items, date),
    }));
}

const staysOn = (items: Item[], date: string) =>
  items.filter((i): i is Stay => i.kind === 'stay' && i.date !== null && i.endDate !== null && i.date <= date && date < i.endDate);

/** Things for the plan that have no day yet. */
export const withoutDay = (items: Item[]) =>
  items.filter((i): i is Transport | Stay | Activity => i.kind !== 'expense' && !i.date);

/**
 * A Google Maps link through the day's activities in order, starting and
 * ending where people sleep. Null when there is nothing to connect.
 */
export function mapsRoute(trip: Pick<Trip, 'items' | 'destinations'>, day: PlanDay): string | null {
  const city = trip.destinations.length === 1 ? trip.destinations[0]!.name : '';
  const query = (item: Item) => [item.title, item.address || city].filter(Boolean).join(', ');
  const morning = staysOn(trip.items, addDays(day.date, -1))[0];
  const activities = day.stops.flatMap((s) => (s.kind === 'activity' ? [query(s.item)] : []));
  if (activities.length === 0) return null;
  const points = [...(morning ? [query(morning)] : []), ...activities, ...(day.nights[0] ? [query(day.nights[0])] : [])];
  const path = points.filter((p, i) => p !== points[i - 1]);
  if (path.length < 2) return null;
  // Google Maps accepts at most nine places between the ends.
  const between = path.slice(1, -1).slice(0, 9);
  const params = [
    ['origin', path[0]!],
    ['destination', path.at(-1)!],
    ...(between.length ? [['waypoints', between.join('|')]] : []),
  ];
  return `https://www.google.com/maps/dir/?api=1&${params.map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&')}`;
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Times to try for an activity, best first. */
function slotsFor({ type, title }: Activity) {
  if (type === 'nightlife') return ['21:00'];
  if (type !== 'meal') return ['10:00', '15:00', '11:30', '16:30'];
  const name = title.toLowerCase();
  if (/breakfast|səhər yeməyi|завтрак/.test(name)) return ['08:30'];
  if (/lunch|nahar|обед/.test(name)) return ['13:00'];
  if (/dinner|supper|şam yeməyi|ужин/.test(name)) return ['19:00'];
  return ['13:00', '19:00'];
}

/**
 * Suggests a day and time for every activity that has none. Days with the
 * fewest activities fill first, around what is already planned and between
 * the arrival on the first day and the departure on the last.
 */
export function arrange(trip: Pick<Trip, 'startDate' | 'endDate' | 'items'>, now: string) {
  const waiting = trip.items.filter((i): i is Activity => i.kind === 'activity' && !i.date && !i.done);
  const days = buildPlan(trip)
    .filter((d) => d.number !== null && d.date >= now)
    .map((day) => {
      const busy = day.stops.flatMap((s) => (s.time ? [minutes(s.time)] : []));
      let from = 0;
      let until = 24 * 60;
      for (const stop of day.stops) {
        if (stop.kind !== 'departure' && stop.kind !== 'arrival') continue;
        const { item } = stop;
        const lands = stop.kind === 'arrival' ? item.endTime : !item.endDate || item.endDate === item.date ? item.endTime : null;
        // An hour to get out of the airport, two and a half to get to one.
        if (day.date === trip.startDate && lands) from = Math.max(from, minutes(lands) + 60);
        if (day.date === trip.endDate && stop.kind === 'departure' && stop.time) {
          until = Math.min(until, minutes(stop.time) - 150);
        }
        // Nothing can happen here after leaving on an overnight journey.
        if (stop.kind === 'departure' && stop.time && item.endDate && item.endDate !== item.date) {
          until = Math.min(until, minutes(stop.time) - 150);
        }
      }
      return { date: day.date, busy, from, until, count: day.stops.filter((s) => s.kind === 'activity').length };
    });

  const placed: { id: string; date: string; time: string }[] = [];
  for (const item of waiting) {
    const slots = slotsFor(item);
    const options = days.flatMap((day) => {
      const time = slots.find((slot) => {
        const at = minutes(slot);
        return at >= day.from && at <= day.until && day.busy.every((b) => Math.abs(b - at) >= 90);
      });
      return time ? [{ day, time }] : [];
    });
    const best = options.sort((a, b) => a.day.count - b.day.count || compare(a.day.date, b.day.date))[0];
    if (!best) continue;
    best.day.busy.push(minutes(best.time));
    best.day.count++;
    placed.push({ id: item.id, date: best.day.date, time: best.time });
  }
  return { placed, left: waiting.length - placed.length };
}

export interface PassengerStats {
  id: string;
  name: string;
  /** What they paid, and their part of what they took part in. */
  paid: number;
  share: number;
  journeys: number;
}

export function summarize(trip: Pick<Trip, 'items' | 'passengers' | 'budget'>) {
  const categories = new Map<Category, number>();
  const people = new Map<string, PassengerStats>(
    trip.passengers.map(({ id, name }) => [id, { id, name, paid: 0, share: 0, journeys: 0 }]),
  );
  let total = 0;
  for (const item of trip.items) {
    // Nobody chosen means everybody.
    const ids = item.passengerIds.length > 0 ? item.passengerIds : trip.passengers.map((p) => p.id);
    if (item.kind === 'transport') for (const id of ids) people.get(id)!.journeys++;
    const cost = costOf(item);
    if (cost === 0) continue;
    total += cost;
    const category = categoryOf(item);
    categories.set(category, (categories.get(category) ?? 0) + cost);
    if (item.paidBy) people.get(item.paidBy)!.paid += cost;
    // Whole units only: the first people carry the remainder.
    ids.forEach((id, i) => {
      people.get(id)!.share += Math.floor(cost / ids.length) + (i < cost % ids.length ? 1 : 0);
    });
  }
  return {
    total,
    percent: trip.budget ? Math.round((total / trip.budget) * 100) : null,
    byCategory: [...categories].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
    byPassenger: [...people.values()],
  };
}
