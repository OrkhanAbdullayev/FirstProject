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

INSERT INTO users (id, email, name, password) VALUES
  ('u1', 'ann@example.com', 'Ann', 'x'), ('u2', 'bob@example.com', 'Bob', 'x');
INSERT INTO trips VALUES ('t1', 'Spring', 'tbilisi', '2027-04-01', '2027-04-08', 'HUF', 100000, 'ABCD2345'),
  ('t2', 'Hike', 'Grandma''s village', '2027-05-01', '2027-05-02', 'EUR', NULL, NULL);
INSERT INTO members VALUES ('t1', 'u1', 'owner'), ('t2', 'u1', 'owner');
INSERT INTO tickets VALUES
  ('k1', 't1', 'train', 'Baku', 'Tbilisi', '2027-04-01T21:10', '2027-04-02T08:50', 'ADY', '38', '4A', 'X7K2', 'note'),
  ('k2', 't1', 'plane', 'Tbilisi', 'Baku', '2027-04-08T18:20', NULL, '', '', '', '', '');
INSERT INTO places VALUES ('p1', 't1', 'Narikala', 'Old town', '', '2027-04-02', '10:00', 1);
INSERT INTO expenses VALUES
  ('e1', 't1', 'Dinner', 4550, 'food', '2027-04-02', 'u1'),
  ('e2', 't1', 'Taxi', 900, 'transport', '2027-04-02', 'u2'),
  ('e3', 't1', 'Magnet', 100, 'shopping', '2027-04-03', NULL);
