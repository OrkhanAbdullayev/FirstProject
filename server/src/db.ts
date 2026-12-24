import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { findCity } from './geo.ts';

// Dates are 'YYYY-MM-DD' and times 'HH:mm', both without a zone: a ticket shows
// the local time printed on it, wherever the phone is.
// Money is stored as an integer in the currency's smallest unit.

/** The first release. Later changes are migrations, so existing data survives. */
const V1 = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  destination TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  currency TEXT NOT NULL,
  budget INTEGER,
  join_code TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS members (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  PRIMARY KEY (trip_id, user_id)
);
CREATE INDEX IF NOT EXISTS members_user ON members(user_id);
CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
  invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (trip_id, email)
);
CREATE INDEX IF NOT EXISTS invites_email ON invites(email);
CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('plane', 'train', 'bus')),
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  departs_at TEXT NOT NULL,
  arrives_at TEXT,
  carrier TEXT NOT NULL,
  number TEXT NOT NULL,
  seat TEXT NOT NULL,
  booking_ref TEXT NOT NULL,
  notes TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tickets_trip ON tickets(trip_id);
CREATE TABLE IF NOT EXISTS places (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  notes TEXT NOT NULL,
  day TEXT,
  time TEXT,
  visited INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS places_trip ON places(trip_id);
CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  amount INTEGER NOT NULL,
  category TEXT NOT NULL,
  date TEXT NOT NULL,
  paid_by TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS expenses_trip ON expenses(trip_id);
`;

/**
 * Tickets, places and expenses become one table of items. Anything can then
 * have a price and files, and shows up in every part of the app it belongs to.
 */
const V2 = `
ALTER TABLE trips ADD COLUMN destinations TEXT NOT NULL DEFAULT '[]';
CREATE TABLE people (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  birth_date TEXT,
  nationality TEXT NOT NULL DEFAULT '',
  passport_number TEXT NOT NULL DEFAULT '',
  passport_expiry TEXT,
  frequent_flyer TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE (owner_id, user_id)
);
CREATE INDEX people_user ON people(user_id);
CREATE TABLE person_requests (
  id TEXT PRIMARY KEY,
  from_user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  UNIQUE (from_user, email)
);
CREATE INDEX person_requests_email ON person_requests(email);
CREATE TABLE passengers (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
  UNIQUE (trip_id, user_id)
);
CREATE INDEX passengers_user ON passengers(user_id);
CREATE INDEX passengers_person ON passengers(person_id);
CREATE TABLE items (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('transport', 'stay', 'activity', 'expense')),
  title TEXT NOT NULL,
  date TEXT,
  time TEXT,
  end_date TEXT,
  end_time TEXT,
  address TEXT NOT NULL DEFAULT '',
  booking_ref TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  price INTEGER,
  extras TEXT NOT NULL DEFAULT '[]',
  paid_by TEXT REFERENCES passengers(id) ON DELETE SET NULL,
  paid_on TEXT,
  done INTEGER NOT NULL DEFAULT 0,
  details TEXT NOT NULL
);
CREATE INDEX items_trip ON items(trip_id);
CREATE INDEX items_paid_by ON items(paid_by);
CREATE TABLE item_passengers (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  passenger_id TEXT NOT NULL REFERENCES passengers(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, passenger_id)
);
CREATE INDEX item_passengers_passenger ON item_passengers(passenger_id);
CREATE TABLE files (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  data BLOB NOT NULL
);
CREATE INDEX files_item ON files(item_id);
CREATE TABLE visits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  country TEXT NOT NULL,
  lat REAL,
  lng REAL,
  UNIQUE (user_id, name, country)
);
`;

type Text = Record<string, string>;

function migrateToItems(db: DatabaseSync) {
  db.exec(V2);
  const all = (sql: string) => db.prepare(sql).all() as Text[];

  for (const trip of all('SELECT id, destination FROM trips')) {
    const city = findCity(trip.destination!);
    const destination = city
      ? { name: city.name, country: city.country, lat: city.lat, lng: city.lng }
      : { name: trip.destination, country: null, lat: null, lng: null };
    db.prepare('UPDATE trips SET destinations = ? WHERE id = ?').run(JSON.stringify([destination]), trip.id!);
  }

  for (const user of all('SELECT id, name, email FROM users')) {
    db.prepare('INSERT INTO people (id, owner_id, user_id, name, email) VALUES (?, ?, ?, ?, ?)').run(
      randomUUID(),
      user.id!,
      user.id!,
      user.name!,
      user.email!,
    );
  }

  // Includes people who left a trip but had paid for something on it.
  const passengers = new Map<string, string>();
  for (const row of all(`
    SELECT x.trip_id, x.user_id, u.name FROM (
      SELECT trip_id, user_id FROM members
      UNION SELECT trip_id, paid_by FROM expenses WHERE paid_by IS NOT NULL
    ) x JOIN users u ON u.id = x.user_id`)) {
    const id = randomUUID();
    passengers.set(`${row.trip_id}|${row.user_id}`, id);
    db.prepare('INSERT INTO passengers (id, trip_id, name, user_id) VALUES (?, ?, ?, ?)').run(
      id,
      row.trip_id!,
      row.name!,
      row.user_id!,
    );
  }

  const insert = db.prepare(`
    INSERT INTO items (id, trip_id, kind, title, date, time, end_date, end_time, address, booking_ref, notes,
      price, paid_by, paid_on, done, details)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  for (const t of all('SELECT * FROM tickets')) {
    const [date, time] = t.departs_at!.split('T');
    const [endDate = null, endTime = null] = t.arrives_at?.split('T') ?? [];
    const details = {
      mode: t.mode,
      carUse: null,
      origin: t.origin,
      destination: t.destination,
      carrier: t.carrier,
      number: t.number,
      seat: t.seat,
      route: 'direct',
      stops: [],
    };
    insert.run(
      t.id!, t.trip_id!, 'transport', '', date!, time!, endDate, endTime, '', t.booking_ref!, t.notes!,
      null, null, null, 0, JSON.stringify(details),
    );
  }
  for (const p of all('SELECT * FROM places')) {
    insert.run(
      p.id!, p.trip_id!, 'activity', p.name!, p.day!, p.time!, null, null, p.address!, '', p.notes!,
      null, null, null, p.visited!, JSON.stringify({ type: 'sight' }),
    );
  }
  for (const e of all(`
    SELECT e.*, e.date BETWEEN t.start_date AND t.end_date AS during FROM expenses e JOIN trips t ON t.id = e.trip_id`)) {
    const [kind, details] = {
      transport: ['transport', BLANK_TRANSPORT],
      stay: ['stay', { room: '' }],
      food: ['activity', { type: 'meal' }],
      activities: ['activity', { type: 'other' }],
      shopping: ['expense', { category: 'shopping' }],
    }[e.category!] ?? ['expense', { category: 'other' }];
    insert.run(
      // A meal or a taxi happened on the day it was paid, unless that was before the trip.
      e.id!, e.trip_id!, kind as string, e.title!, e.during && ['activity', 'transport'].includes(kind as string) ? e.date! : null, null, null, null, '', '', '',
      e.amount!, passengers.get(`${e.trip_id}|${e.paid_by}`) ?? null, e.date!, 0, JSON.stringify(details),
    );
  }

  db.exec('DROP TABLE tickets; DROP TABLE places; DROP TABLE expenses; ALTER TABLE trips DROP COLUMN destination;');
}

/** What is known about transport that was only entered as an expense. */
const BLANK_TRANSPORT = {
  mode: 'other',
  carUse: null,
  origin: '',
  destination: '',
  carrier: '',
  number: '',
  seat: '',
  route: 'direct',
  stops: [],
};

/**
 * Budgets are per person, costs can be split by amount, people have photos, and
 * access to a trip gets a level between viewing and editing.
 */
const V3 = `
ALTER TABLE passengers ADD COLUMN budget INTEGER;
UPDATE trips SET budget = MAX(1, budget / MAX(1, (SELECT COUNT(*) FROM passengers p WHERE p.trip_id = trips.id)))
  WHERE budget IS NOT NULL;
ALTER TABLE items ADD COLUMN link TEXT NOT NULL DEFAULT '';
ALTER TABLE items ADD COLUMN paid_each INTEGER NOT NULL DEFAULT 0;
ALTER TABLE items ADD COLUMN created_by TEXT REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX items_created_by ON items(created_by);
ALTER TABLE item_passengers ADD COLUMN share INTEGER;
CREATE TABLE avatars (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL UNIQUE REFERENCES people(id) ON DELETE CASCADE,
  data BLOB NOT NULL
);
CREATE TABLE members_v3 (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'contributor', 'viewer')),
  hidden INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (trip_id, user_id)
);
-- Until now, taking someone off the passenger list left them able to open the trip.
UPDATE trips SET join_code = NULL WHERE id IN (SELECT m.trip_id FROM members m WHERE m.role != 'owner'
  AND NOT EXISTS (SELECT 1 FROM passengers p WHERE p.trip_id = m.trip_id AND p.user_id = m.user_id));
DELETE FROM members WHERE role != 'owner'
  AND NOT EXISTS (SELECT 1 FROM passengers p WHERE p.trip_id = members.trip_id AND p.user_id = members.user_id);
INSERT INTO members_v3 (trip_id, user_id, role) SELECT trip_id, user_id, role FROM members;
DROP TABLE members;
ALTER TABLE members_v3 RENAME TO members;
CREATE INDEX members_user ON members(user_id);
CREATE TABLE invites_v3 (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('editor', 'contributor', 'viewer')),
  invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  passenger_id TEXT REFERENCES passengers(id) ON DELETE CASCADE,
  UNIQUE (trip_id, email)
);
INSERT INTO invites_v3 (id, trip_id, email, role, invited_by) SELECT id, trip_id, email, role, invited_by FROM invites;
DROP TABLE invites;
ALTER TABLE invites_v3 RENAME TO invites;
CREATE INDEX invites_email ON invites(email);
CREATE INDEX invites_passenger ON invites(passenger_id);
`;

const MIGRATIONS = [(db: DatabaseSync) => db.exec(V1), migrateToItems, (db: DatabaseSync) => db.exec(V3)];

export function openDb(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  // The first release did not record a version, so look for its tables.
  const hasData = version > 0 || db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'trips'").get() !== undefined;
  if (hasData && version < MIGRATIONS.length && path !== ':memory:') {
    const backup = `${path}.before-v${MIGRATIONS.length}`;
    if (!existsSync(backup)) db.prepare('VACUUM INTO ?').run(backup);
  }
  transaction(db, () => {
    for (const migrate of MIGRATIONS.slice(version)) migrate(db);
    db.exec(`PRAGMA user_version = ${MIGRATIONS.length}`);
  });
  return db;
}

export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
