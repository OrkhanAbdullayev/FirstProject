import { addDays, daysBetween } from './dates.ts';
import type { Category, Expense, Place, Ticket, Trip } from './types.ts';

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export type Stop =
  | { kind: 'departure' | 'arrival'; time: string; ticket: Ticket }
  | { kind: 'place'; time: string | null; place: Place };

export interface PlanDay {
  date: string;
  /** Counted from 1, or null for a day outside the trip dates. */
  number: number | null;
  stops: Stop[];
}

/**
 * One entry per day of the trip, plus any day outside it that has something
 * on it, so moving the trip dates never hides a ticket or a place.
 */
export function buildPlan(trip: Pick<Trip, 'startDate' | 'endDate' | 'tickets' | 'places'>): PlanDay[] {
  const days = new Map<string, Stop[]>();
  const length = daysBetween(trip.startDate, trip.endDate) + 1;
  for (let i = 0; i < length; i++) days.set(addDays(trip.startDate, i), []);

  const add = (date: string, stop: Stop) => days.set(date, [...(days.get(date) ?? []), stop]);
  for (const ticket of trip.tickets) {
    const [date = '', time = ''] = ticket.departsAt.split('T');
    add(date, { kind: 'departure', time, ticket });
    const [arrivalDate = '', arrivalTime = ''] = ticket.arrivesAt?.split('T') ?? [];
    // Same-day arrivals are already shown on the departure.
    if (arrivalDate && arrivalDate !== date) add(arrivalDate, { kind: 'arrival', time: arrivalTime, ticket });
  }
  for (const place of trip.places) {
    if (place.day) add(place.day, { kind: 'place', time: place.time, place });
  }

  return [...days]
    .sort(([a], [b]) => compare(a, b))
    .map(([date, stops]) => ({
      date,
      number: date >= trip.startDate && date <= trip.endDate ? daysBetween(trip.startDate, date) + 1 : null,
      // Places without a time go last.
      stops: stops.sort((a, b) => compare(a.time ?? '99:99', b.time ?? '99:99')),
    }));
}

export function summarize(expenses: Expense[]) {
  const categories = new Map<Category, number>();
  const people = new Map<string, { name: string; amount: number }>();
  let total = 0;
  for (const { amount, category, paidBy, paidByName } of expenses) {
    total += amount;
    categories.set(category, (categories.get(category) ?? 0) + amount);
    const key = paidBy ?? '';
    const name = paidByName ?? 'Former member';
    people.set(key, { name, amount: (people.get(key)?.amount ?? 0) + amount });
  }
  return {
    total,
    byCategory: [...categories].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
    byPerson: [...people].map(([id, p]) => ({ id, ...p })).sort((a, b) => b.amount - a.amount),
  };
}
