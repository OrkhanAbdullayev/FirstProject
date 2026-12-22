import { z } from 'zod';

const text = (label: string, max: number) =>
  z.string(`${label} is required`).trim().min(1, `${label} is required`).max(max, `${label} is too long`);
const optionalText = (max: number) => z.string().trim().max(max, 'Text is too long').default('');

const date = z.iso.date('Use a valid date');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a valid time');
const dateTime = z.string().refine((value) => {
  const [d, t, ...rest] = value.split('T');
  return rest.length === 0 && date.safeParse(d).success && time.safeParse(t).success;
}, 'Use a valid date and time');

const email = z
  .string('Email is required')
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email('Enter a valid email address'));

export const register = z.object({
  name: text('Name', 60),
  email,
  password: z
    .string('Password is required')
    .min(8, 'Password must be at least 8 characters')
    .max(200, 'Password is too long'),
});
export const login = z.object({ email, password: z.string('Password is required').max(200) });
export const deleteAccount = z.object({ password: z.string('Password is required').max(200) });

export const trip = z
  .object({
    name: text('Trip name', 80),
    destination: text('Destination', 80),
    startDate: date,
    endDate: date,
    currency: z.string().regex(/^[A-Z]{3}$/, 'Choose a currency'),
    budget: z.int().positive('Budget must be more than zero').nullable().default(null),
  })
  .refine((t) => t.endDate >= t.startDate, 'The trip cannot end before it starts')
  .refine(
    (t) => Date.parse(t.endDate) - Date.parse(t.startDate) <= 365 * 86_400_000,
    'A trip can be at most one year long',
  );

// Arrival may be earlier than departure on the clock (flying east to west over
// the date line), so the two are deliberately not compared.
export const ticket = z.object({
  mode: z.enum(['plane', 'train', 'bus']),
  origin: text('From', 80),
  destination: text('To', 80),
  departsAt: dateTime,
  arrivesAt: dateTime.nullable().default(null),
  carrier: optionalText(80),
  number: optionalText(30),
  seat: optionalText(30),
  bookingRef: optionalText(40),
  notes: optionalText(1000),
});

export const place = z
  .object({
    name: text('Place name', 120),
    address: optionalText(200),
    notes: optionalText(1000),
    day: date.nullable().default(null),
    time: time.nullable().default(null),
    visited: z.boolean().default(false),
  })
  .refine((p) => p.day !== null || p.time === null, 'Choose a day before setting a time');

export const expense = z.object({
  title: text('Title', 120),
  amount: z.int().positive('Amount must be more than zero'),
  category: z.enum(['transport', 'stay', 'food', 'activities', 'shopping', 'other']),
  date,
  paidBy: z.string().nullable(),
});

const role = z.enum(['editor', 'viewer']);
export const invite = z.object({ email, role });
export const memberRole = z.object({ role });
export const join = z.object({
  code: z.string().transform((c) => c.toUpperCase().replace(/[^A-Z0-9]/g, '')),
});
