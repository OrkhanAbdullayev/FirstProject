export type Role = 'owner' | 'editor' | 'viewer';
export type ShareRole = Exclude<Role, 'owner'>;
export type Mode = 'plane' | 'train' | 'bus';
export type Category = 'transport' | 'stay' | 'food' | 'activities' | 'shopping' | 'other';

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface TripInput {
  name: string;
  destination: string;
  /** YYYY-MM-DD */
  startDate: string;
  endDate: string;
  currency: string;
  /** In the currency's smallest unit, like every amount in the app. */
  budget: number | null;
}

export interface TripSummary extends TripInput {
  id: string;
  role: Role;
  memberCount: number;
}

export interface MyInvite {
  id: string;
  role: ShareRole;
  tripName: string;
  destination: string;
  startDate: string;
  endDate: string;
  invitedBy: string;
}

export interface TicketInput {
  mode: Mode;
  origin: string;
  destination: string;
  /** YYYY-MM-DDTHH:mm, the local time printed on the ticket. */
  departsAt: string;
  arrivesAt: string | null;
  carrier: string;
  number: string;
  seat: string;
  bookingRef: string;
  notes: string;
}
export type Ticket = TicketInput & { id: string };

export interface PlaceInput {
  name: string;
  address: string;
  notes: string;
  day: string | null;
  time: string | null;
  visited: boolean;
}
export type Place = PlaceInput & { id: string };

export interface ExpenseInput {
  title: string;
  amount: number;
  category: Category;
  date: string;
  paidBy: string | null;
}
export type Expense = ExpenseInput & { id: string; paidByName: string | null };

export interface Trip extends TripInput {
  id: string;
  role: Role;
  joinCode: string | null;
  members: { id: string; name: string; role: Role }[];
  invites: { id: string; email: string; role: ShareRole }[];
  tickets: Ticket[];
  places: Place[];
  expenses: Expense[];
}
