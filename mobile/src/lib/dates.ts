// Dates are plain 'YYYY-MM-DD' strings. All arithmetic runs in UTC so that
// daylight saving changes can never shift a day.

const DAY_MS = 86_400_000;
export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const pad = (n: number) => String(n).padStart(2, '0');
const toUtc = (date: string) => Date.parse(`${date}T00:00:00Z`);

export function parts(date: string) {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return { year, month, day };
}

export function today(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(date: string, days: number) {
  return new Date(toUtc(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b`; negative when `b` is earlier. */
export function daysBetween(a: string, b: string) {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

export const shortMonth = (date: string) => MONTHS[parts(date).month - 1]!.slice(0, 3);
export const weekday = (date: string) => WEEKDAYS[new Date(toUtc(date)).getUTCDay()]!;

/** "Fri 2 Apr", with the year added when it is not the current one. */
export function formatDate(date: string, now = today()) {
  const { year, day } = parts(date);
  const text = `${weekday(date).slice(0, 3)} ${day} ${shortMonth(date)}`;
  return year === parts(now).year ? text : `${text} ${year}`;
}

/** "1–8 Apr 2027", "28 Mar – 3 Apr 2027" */
export function formatRange(start: string, end: string) {
  const a = parts(start);
  const b = parts(end);
  const tail = `${b.day} ${shortMonth(end)} ${b.year}`;
  if (start === end) return tail;
  if (a.year !== b.year) return `${a.day} ${shortMonth(start)} ${a.year} – ${tail}`;
  if (a.month !== b.month) return `${a.day} ${shortMonth(start)} – ${tail}`;
  return `${a.day}–${tail}`;
}

/** Adds the colon while someone types a time: "0905" becomes "09:05". */
export function typeTime(text: string) {
  let digits = text.replace(/\D/g, '');
  // No hour starts with 3 to 9, so "9" can only mean "09".
  if (/^[3-9]/.test(digits)) digits = `0${digits}`;
  digits = digits.slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
}

/** Accepts "9:05", "905" and "0905". Returns "HH:mm", or null if not a time. */
export function parseTime(text: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim()) ?? /^(\d{1,2})(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? `${pad(hours)}:${pad(minutes)}` : null;
}

/** Weeks of a month, Monday first; null marks cells outside the month. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = `${year}-${pad(month)}-01`;
  const lead = (new Date(toUtc(first)).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = Array.from({ length: Math.ceil((lead + length) / 7) * 7 }, (_, i) => {
    const day = i - lead + 1;
    return day >= 1 && day <= length ? `${year}-${pad(month)}-${pad(day)}` : null;
  });
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export function tripStatus(start: string, end: string, now = today()) {
  if (now > end) return { phase: 'past' as const, label: 'Finished' };
  if (now >= start) {
    return {
      phase: 'now' as const,
      label: `Day ${daysBetween(start, now) + 1} of ${daysBetween(start, end) + 1}`,
    };
  }
  const days = daysBetween(now, start);
  return { phase: 'upcoming' as const, label: days === 1 ? 'Tomorrow' : `In ${days} days` };
}
