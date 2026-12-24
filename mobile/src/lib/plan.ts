import { addDays, daysBetween } from './dates.ts';
import type { Activity, Item, ItemInput, Mode, Passenger, Stay, Transport, Trip, TripSummary } from './types.ts';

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

export interface DayRoute {
  from: string;
  to: string;
  url: string;
}

const TERMINAL: Partial<Record<Mode, string>> = { train: 'train station', bus: 'bus station', ferry: 'ferry terminal' };

/** Where a journey starts or ends, in words Google Maps finds. */
function terminal(place: string, mode: Mode) {
  const code = /\(([A-Z]{3})\)$/.exec(place)?.[1];
  if (code) return { name: `${place} airport`, query: `${code} airport` };
  const kind = mode === 'plane' ? 'airport' : TERMINAL[mode];
  const query = kind ? `${place} ${kind}` : place;
  return { name: query, query };
}

/**
 * Google Maps links for getting around on a day: from the hotel through the
 * activities and back, but also just from the airport to the hotel or from the
 * hotel to the station. A flight, train, bus or ferry in between starts a new
 * route, because that part is not driven or walked.
 */
export function dayRoutes(trip: Pick<Trip, 'items' | 'destinations'>, day: PlanDay): DayRoute[] {
  const city = trip.destinations.length === 1 ? trip.destinations[0]!.name : '';
  const place = (item: Item) => ({ name: item.title, query: [item.title, item.address || city].filter(Boolean).join(', ') });
  const morning = staysOn(trip.items, addDays(day.date, -1))[0];
  const routes = [morning ? [place(morning)] : []];
  const visit = (point: { name: string; query: string }) => {
    const route = routes.at(-1)!;
    if (route.at(-1)?.query !== point.query) route.push(point);
  };
  for (const stop of day.stops) {
    if (stop.kind === 'departure' || stop.kind === 'arrival') {
      const { origin, destination, mode, endDate, date } = stop.item;
      if (!origin || !destination) continue;
      if (stop.kind === 'departure') visit(terminal(origin, mode));
      if (stop.kind === 'arrival' || !endDate || endDate === date) {
        if (mode !== 'car') routes.push([]);
        visit(terminal(destination, mode));
      } else {
        routes.push([]);
      }
    } else {
      visit(place(stop.item));
    }
  }
  const last = day.stops.at(-1);
  const leaves = last?.kind === 'departure' && last.item.endDate !== null && last.item.endDate !== last.item.date;
  if (day.nights[0] && !leaves) visit(place(day.nights[0]));

  return routes
    .filter((route) => route.length > 1)
    .map((route) => {
      const [from, to] = [route[0]!, route.at(-1)!];
      // Google Maps accepts at most nine places between the ends.
      const between = route.slice(1, -1).slice(0, 9);
      const params = [
        ['origin', from.query],
        ['destination', to.query],
        ...(between.length ? [['waypoints', between.map((p) => p.query).join('|')]] : []),
      ];
      return {
        from: from.name,
        to: to.name,
        url: `https://www.google.com/maps/dir/?api=1&${params.map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&')}`,
      };
    });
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

/** What an item costs each passenger. Nobody chosen means everybody. */
export function partsOf(item: Pick<Item, 'price' | 'extras' | 'passengerIds' | 'shares'>, passengers: { id: string }[]) {
  if (item.shares) return new Map(Object.entries(item.shares));
  const ids = item.passengerIds.length > 0 ? item.passengerIds : passengers.map((p) => p.id);
  const cost = costOf(item);
  // Whole units only: the first people carry the remainder.
  return new Map(ids.map((id, i) => [id, Math.floor(cost / ids.length) + (i < cost % ids.length ? 1 : 0)]));
}

export interface PassengerStats extends Passenger {
  paid: number;
  /** Their part of what they took part in. */
  spent: number;
  limit: number | null;
  journeys: number;
}

export function summarize(trip: Pick<Trip, 'items' | 'passengers' | 'budget'>) {
  const categories = new Map<Category, number>();
  const people = new Map<string, PassengerStats & { balance: number }>(
    trip.passengers.map((p) => [p.id, { ...p, paid: 0, spent: 0, balance: 0, limit: p.budget ?? trip.budget, journeys: 0 }]),
  );
  let total = 0;
  for (const item of trip.items) {
    const parts = partsOf(item, trip.passengers);
    if (item.kind === 'transport') for (const id of parts.keys()) people.get(id)!.journeys++;
    const cost = costOf(item);
    if (cost === 0) continue;
    total += cost;
    const category = categoryOf(item);
    categories.set(category, (categories.get(category) ?? 0) + cost);
    for (const [id, part] of parts) {
      const person = people.get(id)!;
      person.spent += part;
      if (item.paidEach) person.paid += part;
      else if (item.paidBy) person.balance -= part;
    }
    if (item.paidBy) {
      const payer = people.get(item.paidBy)!;
      payer.paid += cost;
      payer.balance += cost;
    }
  }
  const byPassenger = [...people.values()];
  return {
    total,
    /** Of everyone together, if everyone has one. */
    budget: byPassenger.length > 0 && byPassenger.every((p) => p.limit !== null)
      ? byPassenger.reduce((sum, p) => sum + p.limit!, 0)
      : null,
    byCategory: [...categories].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
    byPassenger,
    debts: settle(byPassenger),
  };
}

/** Who pays whom so that everyone is even, in few payments. */
function settle(people: { id: string; name: string; balance: number }[]) {
  const open = people.map((p) => ({ ...p })).filter((p) => p.balance !== 0);
  const debts: { from: string; to: string; amount: number }[] = [];
  while (open.length > 1) {
    open.sort((a, b) => a.balance - b.balance);
    const [from, to] = [open[0]!, open.at(-1)!];
    const amount = Math.min(-from.balance, to.balance);
    if (amount <= 0) break;
    debts.push({ from: from.name, to: to.name, amount });
    from.balance += amount;
    to.balance -= amount;
    for (const p of [from, to]) if (p.balance === 0) open.splice(open.indexOf(p), 1);
  }
  return debts;
}

export const canAdd = (trip: Pick<Trip, 'role'>) => trip.role !== 'viewer';
export const canEdit = (trip: Pick<Trip, 'role'>) => trip.role === 'owner' || trip.role === 'editor';
export const canChange = (trip: Pick<Trip, 'role'>, item: Item) => canEdit(trip) || (canAdd(trip) && item.mine);

/** The trip that is happening now, or else the next one, that the person can add to. */
export function tripToAddTo<T extends Pick<TripSummary, 'startDate' | 'endDate' | 'role' | 'hidden'>>(trips: T[], now: string) {
  const open = trips
    .filter((t) => !t.hidden && canAdd(t) && t.endDate >= now)
    .sort((a, b) => compare(a.startDate, b.startDate));
  return open[0] ?? null;
}

/** The name in a full Google Maps link, such as ".../maps/place/Narikala+Fortress/@41.6,44.8". */
export function nameInLink(link: string) {
  const name = /google\.[^/]+\/maps\/place\/([^/@?]+)/.exec(link)?.[1];
  try {
    return name ? decodeURIComponent(name.replaceAll('+', ' ')) : null;
  } catch {
    return null;
  }
}
