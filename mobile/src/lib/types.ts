export type Role = 'owner' | 'editor' | 'contributor' | 'viewer';
export type ShareRole = Exclude<Role, 'owner'>;
export type Mode = 'plane' | 'train' | 'bus' | 'ferry' | 'car' | 'other';
export type CarUse = 'rental' | 'taxi' | 'personal';
export type RouteType = 'direct' | 'transit' | 'connecting';
export type ActivityType = 'sight' | 'museum' | 'meal' | 'tour' | 'event' | 'nature' | 'nightlife' | 'other';
export type Kind = 'transport' | 'stay' | 'activity' | 'expense';

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Destination {
  name: string;
  /** Two-letter code, or null for a place typed by hand. */
  country: string | null;
  lat: number | null;
  lng: number | null;
}

export interface GeoResult {
  name: string;
  country: string;
  lat: number | null;
  lng: number | null;
  /** Set for airports. */
  code: string | null;
  detail: string | null;
}

export interface TripInput {
  name: string;
  destinations: Destination[];
  /** YYYY-MM-DD */
  startDate: string;
  endDate: string;
  currency: string;
  /** For one person, in the currency's smallest unit like every amount in the app. */
  budget: number | null;
}

/** Enough to draw someone's avatar. */
export interface Face {
  id: string;
  name: string;
  /** Id of their photo. */
  avatar: string | null;
}

export interface TripSummary extends TripInput {
  id: string;
  role: Role;
  /** Taken off the person's own list. The others still see the trip. */
  hidden: boolean;
  passengers: Face[];
}

export interface MyInvite {
  id: string;
  role: ShareRole;
  tripName: string;
  destinations: Destination[];
  startDate: string;
  endDate: string;
  invitedBy: string;
}

export interface Home {
  trips: TripSummary[];
  invites: MyInvite[];
  personRequests: { id: string; name: string }[];
}

export interface Extra {
  label: string;
  amount: number;
}

export interface Stop {
  place: string;
  arrives: string | null;
  departs: string | null;
  number: string;
}

/** What every item has. Dates are YYYY-MM-DD, times HH:mm, both local to the place. */
export interface Common {
  title: string;
  date: string | null;
  time: string | null;
  endDate: string | null;
  endTime: string | null;
  address: string;
  bookingRef: string;
  notes: string;
  /** A map or web page, or empty. */
  link: string;
  price: number | null;
  extras: Extra[];
  /** Passenger ids. */
  paidBy: string | null;
  /** Everyone paid their own part. */
  paidEach: boolean;
  paidOn: string | null;
  passengerIds: string[];
  /** Amount per passenger, or null when split equally. */
  shares: Record<string, number> | null;
  done: boolean;
}

export interface TransportFields {
  mode: Mode;
  carUse: CarUse | null;
  origin: string;
  destination: string;
  carrier: string;
  number: string;
  seat: string;
  route: RouteType;
  stops: Stop[];
}

export type ItemInput = Common &
  (
    | ({ kind: 'transport' } & TransportFields)
    | { kind: 'stay'; room: string }
    | { kind: 'activity'; type: ActivityType }
    | { kind: 'expense'; category: 'shopping' | 'other' }
  );

export interface TicketFile {
  id: string;
  name: string;
  type: string;
  size: number;
}

/** Transport, a stay, an activity or another expense: one record for the whole app. */
export type Item = ItemInput & {
  id: string;
  /** Added by the signed-in person. */
  mine: boolean;
  files: TicketFile[];
};
export type Transport = Extract<Item, { kind: 'transport' }>;
export type Stay = Extract<Item, { kind: 'stay' }>;
export type Activity = Extract<Item, { kind: 'activity' }>;

export interface Passenger extends Face {
  /** Their own budget, when it differs from the trip's. */
  budget: number | null;
  userId: string | null;
  /** Set when the passenger comes from the signed-in person's own profile. */
  personId: string | null;
}

export interface Trip extends TripInput {
  id: string;
  role: Role;
  joinCode: string | null;
  members: { id: string; name: string; role: Role }[];
  /** `email` is null for a passenger who was invited by name. */
  invites: { id: string; email: string | null; passengerId: string | null; role: ShareRole }[];
  passengers: Passenger[];
  items: Item[];
}

export interface PersonInput {
  name: string;
  phone: string;
  email: string;
  birthDate: string | null;
  nationality: string;
  passportNumber: string;
  passportExpiry: string | null;
  frequentFlyer: string;
  notes: string;
}
export type Person = PersonInput & Face & { userId: string | null };

export interface People {
  me: Person;
  people: Person[];
  /** People who let the signed-in person into a trip. `id` is their user id. */
  fellows: Face[];
  sentRequests: { id: string; email: string }[];
  sharedWith: { id: string; name: string }[];
}

export interface Visit {
  id: string;
  name: string;
  country: string;
  lat: number | null;
  lng: number | null;
}

/** A trip in the history of expenses. */
export type ExpenseTrip = Pick<Trip, 'id' | 'name' | 'currency' | 'passengers' | 'items'>;
