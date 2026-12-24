import { z } from 'zod';

const text = (label: string, max: number) =>
  z.string(`${label} is required`).trim().min(1, `${label} is required`).max(max, `${label} is too long`);
const optionalText = (max: number) => z.string().trim().max(max, 'Text is too long').default('');

const date = z.iso.date('Use a valid date');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a valid time');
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

const country = z.string().regex(/^[A-Z]{2}$/, 'Choose a place from the list');
const coordinate = z.number().min(-180).max(180).nullable().default(null);

const budget = z.int().positive('Budget must be more than zero').nullable().default(null);

export const trip = z
  .object({
    name: text('Trip name', 80),
    destinations: z
      .array(z.object({ name: text('Destination', 80), country: country.nullable(), lat: coordinate, lng: coordinate }))
      .min(1, 'Add at least one destination')
      .max(30, 'That is too many destinations'),
    startDate: date,
    endDate: date,
    currency: z.string().regex(/^[A-Z]{3}$/, 'Choose a currency'),
    /** For one person. */
    budget,
  })
  .refine((t) => t.endDate >= t.startDate, 'The trip cannot end before it starts')
  .refine(
    (t) => Date.parse(t.endDate) - Date.parse(t.startDate) <= 365 * 86_400_000,
    'A trip can be at most one year long',
  );
/** People from the creator's profile who come along. */
export const newTripPeople = z.object({
  personIds: z.array(z.string()).max(50).default([]),
  userIds: z.array(z.string()).max(50).default([]),
});

const amount = z.int().min(0, 'An amount cannot be negative').max(1e13, 'The amount is too large');
const common = {
  title: optionalText(120),
  date: date.nullable().default(null),
  time: time.nullable().default(null),
  endDate: date.nullable().default(null),
  endTime: time.nullable().default(null),
  address: optionalText(200),
  bookingRef: optionalText(40),
  notes: optionalText(1000),
  link: z
    .union([z.literal(''), z.url({ protocol: /^https?$/, error: 'Enter a link that starts with https://' }).max(2000)])
    .default(''),
  price: amount.nullable().default(null),
  /** Costs on top of the price, such as luggage or a seat. */
  extras: z.array(z.object({ label: text('Name of the extra cost', 60), amount })).max(20).default([]),
  paidBy: z.string().nullable().default(null),
  /** Everyone paid their own part, so nobody owes anything. */
  paidEach: z.boolean().default(false),
  paidOn: date.nullable().default(null),
  passengerIds: z.array(z.string()).max(50).default([]),
  /** Amount per passenger id, or null to split equally. */
  shares: z.record(z.string(), amount).nullable().default(null),
  done: z.boolean().default(false),
};

export const item = z
  .discriminatedUnion('kind', [
    z.object({
      ...common,
      kind: z.literal('transport'),
      mode: z.enum(['plane', 'train', 'bus', 'ferry', 'car', 'other']),
      carUse: z.enum(['rental', 'taxi', 'personal']).nullable().default(null),
      origin: optionalText(120),
      destination: optionalText(120),
      carrier: optionalText(80),
      number: optionalText(30),
      seat: optionalText(60),
      /** transit: it stops on the way. connecting: people change vehicles. */
      route: z.enum(['direct', 'transit', 'connecting']).default('direct'),
      stops: z
        .array(
          z.object({
            place: text('Stop', 120),
            arrives: time.nullable().default(null),
            departs: time.nullable().default(null),
            number: optionalText(30),
          }),
        )
        .max(10)
        .default([]),
    }),
    z.object({ ...common, kind: z.literal('stay'), room: optionalText(60) }),
    z.object({
      ...common,
      kind: z.literal('activity'),
      type: z.enum(['sight', 'museum', 'meal', 'tour', 'event', 'nature', 'nightlife', 'other']),
    }),
    z.object({ ...common, kind: z.literal('expense'), category: z.enum(['shopping', 'other']) }),
  ])
  .superRefine((i, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (i.kind === 'transport') {
      if (!i.title && !(i.origin && i.destination)) fail('Enter where it leaves from and goes to');
    } else if (!i.title) {
      fail(i.kind === 'stay' ? 'Enter the name of the hotel or place' : 'Enter a name');
    }
    if (i.kind === 'stay' && i.date && i.endDate && i.endDate < i.date) fail('Check-out cannot be before check-in');
    if (i.shares) {
      const total = (i.price ?? 0) + i.extras.reduce((sum, extra) => sum + extra.amount, 0);
      const ids = Object.keys(i.shares);
      const complete = ids.length === new Set(i.passengerIds).size && i.passengerIds.every((id) => ids.includes(id));
      if (!complete || Object.values(i.shares).reduce((sum, share) => sum + share, 0) !== total) {
        fail('The parts have to add up to the total cost');
      }
    }
    if (i.kind === 'expense' && !i.price) fail('Amount must be more than zero');
  });
export const done = z.object({ done: z.boolean() });

export const schedule = z.object({
  items: z.array(z.object({ id: z.string(), date, time: time.nullable() })).min(1).max(200),
});

export const person = z.object({
  name: text('Name', 60),
  phone: optionalText(40),
  email: z.union([z.literal(''), email]).default(''),
  birthDate: date.nullable().default(null),
  nationality: z.union([z.literal(''), country]).default(''),
  passportNumber: optionalText(30),
  passportExpiry: date.nullable().default(null),
  frequentFlyer: optionalText(80),
  notes: optionalText(1000),
});
export const personRequest = z.object({ email });
export const passenger = z.union([z.object({ personId: z.string() }), z.object({ userId: z.string() })]);
export const passengerBudget = z.object({ budget });
export const hidden = z.object({ hidden: z.boolean() });
export const visit = z.object({ name: text('City', 80), country, lat: coordinate, lng: coordinate });

const role = z.enum(['editor', 'contributor', 'viewer']);
export const invite = z.object({ email, role, passengerId: z.string().nullable().default(null) });
/** Null takes the access away. */
export const access = z.object({ role: role.nullable() });
export const join = z.object({
  code: z.string().transform((c) => c.toUpperCase().replace(/[^A-Z0-9]/g, '')),
});
