import { addDays, daysBetween } from './dates.ts';
import type { Passenger } from './types.ts';

export interface Leg {
  from: string;
  to: string;
  number: string;
  date: string;
  seat: string;
}

export interface BoardingPass {
  /** As printed: "SURNAME/GIVEN MR" */
  name: string;
  bookingRef: string;
  legs: Leg[];
}

/**
 * Reads the text of a boarding pass barcode (IATA Resolution 792). It holds the
 * day of the year but not the year or any times, so the nearest such day to
 * `now` is used. Returns null for any other barcode.
 */
export function parseBoardingPass(text: string, now: string): BoardingPass | null {
  const count = Number(text[1]);
  if (text[0] !== 'M' || !(count >= 1 && count <= 4)) return null;

  const legs: Leg[] = [];
  let bookingRef = '';
  let at = 23;
  for (let i = 0; i < count; i++) {
    const field = (start: number, length: number) => text.slice(at + start, at + start + length).trim();
    const [from, to, day] = [field(7, 3), field(10, 3), Number(field(21, 3))];
    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to) || !(day >= 1 && day <= 366)) return null;
    bookingRef ||= field(0, 7);
    legs.push({
      from,
      to,
      number: `${field(13, 3)} ${field(16, 5).replace(/^0+/, '')}`,
      date: nearestDate(day, now),
      seat: field(25, 4).replace(/^0+/, ''),
    });
    const extra = parseInt(field(35, 2), 16) || 0;
    at += 37 + extra;
  }
  return { name: text.slice(2, 22).trim(), bookingRef, legs };
}

function nearestDate(dayOfYear: number, now: string) {
  const year = Number(now.slice(0, 4));
  return [year - 1, year, year + 1]
    .map((y) => addDays(`${y}-01-01`, dayOfYear - 1))
    .reduce((best, date) => (Math.abs(daysBetween(now, date)) < Math.abs(daysBetween(now, best)) ? date : best));
}

const words = (name: string) =>
  name
    .toUpperCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('İ', 'I')
    .replaceAll('Ə', 'A')
    .split(/[^A-Z]+/)
    .filter((word) => word.length > 1);

/** The one passenger whose names are all on the boarding pass, if there is exactly one. */
export function matchPassenger(printed: string, passengers: Passenger[]) {
  // Airlines often join given names and titles ("ORKHANMR"), so compare starts.
  const on = words(printed);
  const matches = passengers.filter((p) => {
    const own = words(p.name);
    return own.length > 0 && own.every((word) => on.some((w) => w.startsWith(word)));
  });
  return matches.length === 1 ? matches[0]! : null;
}
