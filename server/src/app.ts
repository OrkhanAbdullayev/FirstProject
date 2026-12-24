import { randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import cors from 'cors';
import express, { type ErrorRequestHandler, type Request, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { hashPassword, hashToken, newJoinCode, newToken, verifyPassword } from './auth.ts';
import { transaction } from './db.ts';
import { findAirports, search } from './geo.ts';
import { fileType, readBoardingPasses } from './scan.ts';
import * as schemas from './schemas.ts';

type Row = Record<string, SQLInputValue>;
type Role = 'owner' | 'editor' | 'contributor' | 'viewer';
const RANK: Record<Role, number> = { viewer: 0, contributor: 1, editor: 2, owner: 3 };
const SESSION_MS = 180 * 86_400_000;

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const TRIP_COLUMNS = `t.id, t.name, t.destinations, t.start_date AS startDate, t.end_date AS endDate,
  t.currency, t.budget`;

const ITEM_COLUMNS = `id, kind, title, date, time, end_date AS endDate, end_time AS endTime, address,
  booking_ref AS bookingRef, notes, price, extras, paid_by AS paidBy, paid_on AS paidOn, done, details,
  link, paid_each AS paidEach, created_by AS createdBy`;

const PERSON_COLUMNS = `d.phone, d.email, d.birth_date AS birthDate, d.nationality,
  d.passport_number AS passportNumber, d.passport_expiry AS passportExpiry,
  d.frequent_flyer AS frequentFlyer, d.notes`;

/** Owners of trips that a person was let into. */
const FELLOWS = `SELECT o.user_id FROM members m JOIN members o ON o.trip_id = m.trip_id AND o.role = 'owner'
  WHERE m.user_id = ? AND o.user_id != m.user_id`;

/** The photo of passenger p: their own if they have an account. */
const PASSENGER_AVATAR = `(SELECT a.id FROM avatars a WHERE a.person_id = CASE WHEN p.user_id IS NULL THEN p.person_id
  ELSE (SELECT s.id FROM people s WHERE s.owner_id = p.user_id AND s.user_id = p.user_id) END)`;

const MAX_AVATAR = 1024 * 1024;
const MAX_FILE = 10 * 1024 * 1024;
const MAX_TRIP_FILES = 300 * 1024 * 1024;

export interface AppOptions {
  /** Attempts allowed per IP in 15 minutes on password and join-code routes. */
  attemptLimit?: number;
  /** Number of reverse proxies in front of the server. */
  trustProxy?: number;
}

export function createApp(db: DatabaseSync, { attemptLimit = 30, trustProxy = 0 }: AppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  // Sessions are bearer tokens, never cookies, so any origin may call the API.
  app.use(cors());
  app.use(express.json({ limit: '64kb' }));

  const get = (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).get(...args) as Row | undefined;
  const all = (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).all(...args) as Row[];
  const run = (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).run(...args);

  const limited = () =>
    rateLimit({
      windowMs: 15 * 60_000,
      limit: attemptLimit,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many attempts. Try again in a few minutes.' },
    });

  const publicUser = (user: Row) => ({ id: user.id, name: user.name, email: user.email });

  function startSession(userId: SQLInputValue) {
    const token = newToken();
    run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
    run('INSERT INTO sessions VALUES (?, ?, ?)', hashToken(token), userId, Date.now() + SESSION_MS);
    return token;
  }

  const bearer = (req: Request) => /^Bearer (\S+)$/.exec(req.get('authorization') ?? '')?.[1] ?? '';

  function currentUser(req: Request) {
    const user = get(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
      hashToken(bearer(req)),
      Date.now(),
    );
    if (!user) throw new HttpError(401, 'Please sign in again');
    return user as Row & { id: string; email: string; password: string };
  }

  /** Returns the caller, or 404 for non-members so trip ids reveal nothing. */
  function requireRole(req: Request, needed: Role) {
    const user = currentUser(req);
    const member = get(
      'SELECT role FROM members WHERE trip_id = ? AND user_id = ?',
      String(req.params.tripId),
      user.id,
    );
    if (!member) throw new HttpError(404, 'Trip not found');
    const role = member.role as Role;
    if (RANK[role] < RANK[needed]) {
      throw new HttpError(
        403,
        needed === 'owner' ? 'Only the trip owner can do that' : 'You can view this trip but not change it',
      );
    }
    return { user, role, tripId: String(req.params.tripId) };
  }

  /** People who can only add things may still change what they added themselves. */
  function requireItem(req: Request) {
    const access = requireRole(req, 'contributor');
    const itemId = String(req.params.itemId);
    const item = get('SELECT created_by FROM items WHERE id = ? AND trip_id = ?', itemId, access.tripId);
    if (!item) throw new HttpError(404, 'This was already deleted');
    if (access.role === 'contributor' && item.created_by !== access.user.id) {
      throw new HttpError(403, 'You can only change what you added yourself');
    }
    return { ...access, itemId };
  }

  /** Everyone on a trip travels on it, until someone takes them off the list. */
  function addPassenger(tripId: string, name: SQLInputValue, userId: SQLInputValue, personId: SQLInputValue = null) {
    run(
      `INSERT INTO passengers (id, trip_id, name, user_id, person_id) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (trip_id, user_id) DO NOTHING`,
      randomUUID(),
      tripId,
      name,
      userId,
      personId,
    );
  }

  /** Copies someone from the caller's own profile onto a trip. */
  function addPerson(tripId: string, personId: string, ownerId: string) {
    const person = get('SELECT name, user_id FROM people WHERE id = ? AND owner_id = ?', personId, ownerId);
    if (!person) throw new HttpError(404, 'This passenger is not in your profile');
    if (get('SELECT 1 FROM passengers WHERE trip_id = ? AND person_id = ?', tripId, personId)) return;
    addPassenger(tripId, person.name!, person.user_id!, personId);
  }

  /** Copies someone who shared a trip with the caller onto another trip. */
  function addFellow(tripId: string, userId: string, callerId: string) {
    const fellow = get(`SELECT name FROM users WHERE id = ? AND id IN (${FELLOWS})`, userId, callerId);
    if (!fellow) throw new HttpError(404, 'You have not travelled with this person');
    addPassenger(tripId, fellow.name!, userId);
  }

  const upload = express.raw({ type: () => true, limit: MAX_FILE });
  function uploaded(req: Request): Buffer {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new HttpError(400, 'The file is empty');
    return req.body;
  }

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ---- Accounts ----

  const authLimit = limited();

  app.post('/auth/register', authLimit, async (req, res) => {
    const body = schemas.register.parse(req.body);
    const password = await hashPassword(body.password);
    const id = randomUUID();
    const added = run(
      'INSERT INTO users (id, email, name, password) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO NOTHING',
      id,
      body.email,
      body.name,
      password,
    );
    if (added.changes === 0) throw new HttpError(409, 'An account with this email already exists');
    run('INSERT INTO people (id, owner_id, user_id, name, email) VALUES (?, ?, ?, ?, ?)', randomUUID(), id, id, body.name, body.email);
    res.status(201).json({ token: startSession(id), user: { id, name: body.name, email: body.email } });
  });

  app.post('/auth/login', authLimit, async (req, res) => {
    const body = schemas.login.parse(req.body);
    const user = get('SELECT * FROM users WHERE email = ?', body.email);
    if (!(await verifyPassword(body.password, user?.password as string | undefined)) || !user) {
      throw new HttpError(400, 'Wrong email or password');
    }
    res.json({ token: startSession(user.id!), user: publicUser(user) });
  });

  app.post('/auth/logout', (req, res) => {
    run('DELETE FROM sessions WHERE token_hash = ?', hashToken(bearer(req)));
    res.status(204).end();
  });

  app.post('/me/delete', authLimit, async (req, res) => {
    const user = currentUser(req);
    const { password } = schemas.deleteAccount.parse(req.body);
    if (!(await verifyPassword(password, user.password))) throw new HttpError(400, 'Wrong password');
    transaction(db, () => {
      run(
        `DELETE FROM trips WHERE id IN (SELECT trip_id FROM members WHERE user_id = ? AND role = 'owner')`,
        user.id,
      );
      run('DELETE FROM invites WHERE email = ?', user.email);
      run('DELETE FROM person_requests WHERE email = ?', user.email);
      run("UPDATE passengers SET name = 'Former member' WHERE user_id = ?", user.id);
      run('DELETE FROM users WHERE id = ?', user.id);
    });
    res.status(204).end();
  });

  // ---- Trips ----

  const withDestinations = (row: Row) => ({ ...row, destinations: JSON.parse(row.destinations as string) });

  app.get('/trips', (req, res) => {
    const user = currentUser(req);
    res.json({
      trips: all(
        `SELECT ${TRIP_COLUMNS}, m.role, m.hidden
         FROM trips t JOIN members m ON m.trip_id = t.id
         WHERE m.user_id = ? ORDER BY t.start_date, t.name`,
        user.id,
      ).map((row) => ({
        ...withDestinations(row),
        hidden: row.hidden === 1,
        passengers: all(
          `SELECT p.id, p.name, ${PASSENGER_AVATAR} AS avatar FROM passengers p WHERE p.trip_id = ? ORDER BY p.rowid`,
          row.id!,
        ),
      })),
      invites: all(
        `SELECT i.id, i.role, t.name AS tripName, t.destinations, t.start_date AS startDate,
           t.end_date AS endDate, u.name AS invitedBy
         FROM invites i JOIN trips t ON t.id = i.trip_id JOIN users u ON u.id = i.invited_by
         WHERE i.email = ? ORDER BY t.start_date`,
        user.email,
      ).map(withDestinations),
      personRequests: all(
        `SELECT r.id, u.name FROM person_requests r JOIN users u ON u.id = r.from_user
         WHERE r.email = ? ORDER BY u.name`,
        user.email,
      ),
    });
  });

  app.post('/trips', (req, res) => {
    const user = currentUser(req);
    const body = schemas.trip.parse(req.body);
    const { personIds, userIds } = schemas.newTripPeople.parse(req.body);
    const id = randomUUID();
    transaction(db, () => {
      run(
        `INSERT INTO trips (id, name, destinations, start_date, end_date, currency, budget)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        id,
        body.name,
        JSON.stringify(body.destinations),
        body.startDate,
        body.endDate,
        body.currency,
        body.budget,
      );
      run(`INSERT INTO members (trip_id, user_id, role) VALUES (?, ?, 'owner')`, id, user.id);
      addPassenger(id, user.name!, user.id);
      for (const personId of personIds) addPerson(id, personId, user.id);
      for (const userId of userIds) addFellow(id, userId, user.id);
    });
    res.status(201).json({ id });
  });

  const readPassengers = (tripId: string, userId: string) =>
    // personId is only for the member whose profile the passenger comes from.
    all(
      `SELECT p.id, p.name, p.user_id AS userId, p.budget, d.id AS personId, ${PASSENGER_AVATAR} AS avatar
       FROM passengers p LEFT JOIN people d ON d.id = p.person_id AND d.owner_id = ?
       WHERE p.trip_id = ? ORDER BY p.rowid`,
      userId,
      tripId,
    );

  function readItems(tripId: string, userId: string) {
    const travellers = new Map<unknown, { ids: string[]; shares: Record<string, number> | null }>();
    for (const row of all(
      `SELECT ip.item_id AS itemId, ip.passenger_id AS id, ip.share FROM item_passengers ip
       JOIN items i ON i.id = ip.item_id WHERE i.trip_id = ? ORDER BY ip.rowid`,
      tripId,
    )) {
      const entry = travellers.get(row.itemId) ?? { ids: [], shares: null };
      entry.ids.push(row.id as string);
      if (row.share !== null) entry.shares = { ...entry.shares, [row.id as string]: row.share as number };
      travellers.set(row.itemId, entry);
    }
    const files = new Map<unknown, unknown[]>();
    for (const { itemId, ...file } of all(
      `SELECT f.item_id AS itemId, f.id, f.name, f.type, f.size FROM files f
       JOIN items i ON i.id = f.item_id WHERE i.trip_id = ? ORDER BY f.rowid`,
      tripId,
    )) {
      files.set(itemId, [...(files.get(itemId) ?? []), file]);
    }
    return all(
      `SELECT ${ITEM_COLUMNS} FROM items WHERE trip_id = ?
       ORDER BY date IS NULL, date, time IS NULL, time, rowid`,
      tripId,
    ).map(({ details, extras, done, paidEach, createdBy, ...item }) => ({
      ...item,
      ...JSON.parse(details as string),
      extras: JSON.parse(extras as string),
      done: done === 1,
      paidEach: paidEach === 1,
      mine: createdBy === userId,
      passengerIds: travellers.get(item.id)?.ids ?? [],
      shares: travellers.get(item.id)?.shares ?? null,
      files: files.get(item.id) ?? [],
    }));
  }

  app.get('/trips/:tripId', (req, res) => {
    const { user, role, tripId } = requireRole(req, 'viewer');
    const trip = get(`SELECT ${TRIP_COLUMNS}, t.join_code AS joinCode FROM trips t WHERE t.id = ?`, tripId)!;
    const isOwner = role === 'owner';
    res.json({
      ...withDestinations(trip),
      joinCode: isOwner ? trip.joinCode : null,
      role,
      members: all(
        `SELECT u.id, u.name, m.role FROM members m JOIN users u ON u.id = m.user_id
         WHERE m.trip_id = ? ORDER BY m.role = 'owner' DESC, u.name`,
        tripId,
      ),
      // The owner may not know the email of a passenger who was invited by name.
      invites: isOwner
        ? all(
            `SELECT id, CASE WHEN passenger_id IS NULL THEN email END AS email, passenger_id AS passengerId, role
             FROM invites WHERE trip_id = ? ORDER BY email`,
            tripId,
          )
        : [],
      passengers: readPassengers(tripId, user.id),
      items: readItems(tripId, user.id),
    });
  });

  /** Everything that cost something, on every trip the caller can open. */
  app.get('/expenses', (req, res) => {
    const user = currentUser(req);
    const trips = all(
      `SELECT ${TRIP_COLUMNS} FROM trips t JOIN members m ON m.trip_id = t.id
       WHERE m.user_id = ? AND m.hidden = 0 ORDER BY t.start_date DESC, t.name`,
      user.id,
    );
    res.json({
      trips: trips.map(({ id, name, currency }) => ({
        id,
        name,
        currency,
        passengers: readPassengers(id as string, user.id),
        items: readItems(id as string, user.id).filter((item) => (item as Row).price || item.extras.length > 0),
      })),
    });
  });

  /** Removes a trip from the caller's own list, or puts it back. */
  app.put('/trips/:tripId/hidden', (req, res) => {
    const { user, tripId } = requireRole(req, 'viewer');
    const { hidden } = schemas.hidden.parse(req.body);
    run('UPDATE members SET hidden = ? WHERE trip_id = ? AND user_id = ?', Number(hidden), tripId, user.id);
    res.status(204).end();
  });

  app.put('/trips/:tripId', (req, res) => {
    const { tripId } = requireRole(req, 'editor');
    const body = schemas.trip.parse(req.body);
    const current = get('SELECT currency FROM trips WHERE id = ?', tripId)!;
    const priced = "SELECT 1 FROM items WHERE trip_id = ? AND (price IS NOT NULL OR extras != '[]')";
    if (body.currency !== current.currency && get(priced, tripId)) {
      throw new HttpError(409, 'The currency cannot change once the trip has expenses');
    }
    run(
      `UPDATE trips SET name = ?, destinations = ?, start_date = ?, end_date = ?, currency = ?, budget = ?
       WHERE id = ?`,
      body.name,
      JSON.stringify(body.destinations),
      body.startDate,
      body.endDate,
      body.currency,
      body.budget,
      tripId,
    );
    res.status(204).end();
  });

  app.delete('/trips/:tripId', (req, res) => {
    const { tripId } = requireRole(req, 'owner');
    run('DELETE FROM trips WHERE id = ?', tripId);
    res.status(204).end();
  });

  // ---- Items: transport, stays, activities and other expenses ----

  function saveItem(req: Request, tripId: string, id: string, createdBy: string | null) {
    const {
      kind, title, date, time, endDate, endTime, address, bookingRef, notes, link, price, extras,
      paidBy, paidEach, paidOn, passengerIds, shares, done, ...details
    } = schemas.item.parse(req.body);
    const onTrip = new Set(all('SELECT id FROM passengers WHERE trip_id = ?', tripId).map((p) => p.id));
    if ([...passengerIds, ...(paidBy ? [paidBy] : [])].some((p) => !onTrip.has(p))) {
      throw new HttpError(400, 'Choose passengers who are on this trip');
    }
    if ('stops' in details && details.route === 'direct') details.stops = [];
    transaction(db, () => {
      if (createdBy) {
        run(
          `INSERT INTO items (id, trip_id, kind, title, details, created_by) VALUES (?, ?, ?, '', '', ?)`,
          id, tripId, kind, createdBy,
        );
      }
      const updated = run(
        `UPDATE items SET kind = ?, title = ?, date = ?, time = ?, end_date = ?, end_time = ?, address = ?,
           booking_ref = ?, notes = ?, price = ?, extras = ?, paid_by = ?, paid_on = ?, done = ?, details = ?,
           link = ?, paid_each = ?
         WHERE id = ? AND trip_id = ?`,
        kind, title, date, time, endDate, endTime, address, bookingRef, notes, price, JSON.stringify(extras),
        paidEach ? null : paidBy, paidOn, Number(done), JSON.stringify(details), link, Number(paidEach), id, tripId,
      );
      if (updated.changes === 0) throw new HttpError(404, 'This was already deleted');
      run('DELETE FROM item_passengers WHERE item_id = ?', id);
      for (const passengerId of new Set(passengerIds)) {
        run('INSERT INTO item_passengers VALUES (?, ?, ?)', id, passengerId, shares?.[passengerId] ?? null);
      }
    });
  }

  app.post('/trips/:tripId/items', (req, res) => {
    const { user, tripId } = requireRole(req, 'contributor');
    const id = randomUUID();
    saveItem(req, tripId, id, user.id);
    res.status(201).json({ id });
  });

  app.put('/trips/:tripId/items/:itemId', (req, res) => {
    const { tripId, itemId } = requireItem(req);
    saveItem(req, tripId, itemId, null);
    res.status(204).end();
  });

  app.put('/trips/:tripId/items/:itemId/done', (req, res) => {
    const { itemId } = requireItem(req);
    const { done } = schemas.done.parse(req.body);
    run('UPDATE items SET done = ? WHERE id = ?', Number(done), itemId);
    res.status(204).end();
  });

  app.delete('/trips/:tripId/items/:itemId', (req, res) => {
    run('DELETE FROM items WHERE id = ?', requireItem(req).itemId);
    res.status(204).end();
  });

  /** Gives several items a day at once. */
  app.post('/trips/:tripId/schedule', (req, res) => {
    const { tripId } = requireRole(req, 'editor');
    const { items } = schemas.schedule.parse(req.body);
    transaction(db, () => {
      for (const item of items) {
        run('UPDATE items SET date = ?, time = ? WHERE id = ? AND trip_id = ?', item.date, item.time, item.id, tripId);
      }
    });
    res.status(204).end();
  });

  // ---- Files ----

  /** Checked before the upload is read. */
  const canChangeItem: RequestHandler = (req, _res, next) => {
    requireItem(req);
    next();
  };

  app.post('/trips/:tripId/items/:itemId/files', canChangeItem, upload, (req, res) => {
    const tripId = String(req.params.tripId);
    const itemId = String(req.params.itemId);
    const data = uploaded(req);
    const type = fileType(data);
    if (!type) throw new HttpError(400, 'Only PDF files and photos can be attached');
    const { used } = get(
      `SELECT COALESCE(SUM(f.size), 0) AS used FROM files f JOIN items i ON i.id = f.item_id WHERE i.trip_id = ?`,
      tripId,
    ) as { used: number };
    if (used + data.length > MAX_TRIP_FILES) throw new HttpError(413, 'This trip has no space left for files');
    const name = String(req.query.name ?? '').replace(/[\p{C}/\\]/gu, '').trim().slice(0, 120) || 'Ticket';
    const id = randomUUID();
    run('INSERT INTO files VALUES (?, ?, ?, ?, ?, ?)', id, itemId, name, type, data.length, data);
    res.status(201).json({ id });
  });

  app.get('/trips/:tripId/files/:fileId', (req, res) => {
    const { tripId } = requireRole(req, 'viewer');
    const file = get(
      'SELECT f.name, f.type, f.data FROM files f JOIN items i ON i.id = f.item_id WHERE f.id = ? AND i.trip_id = ?',
      String(req.params.fileId),
      tripId,
    );
    if (!file) throw new HttpError(404, 'This file was deleted');
    res.set({
      'Content-Type': file.type as string,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(file.name as string)}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    });
    res.send(Buffer.from(file.data as Uint8Array));
  });

  app.delete('/trips/:tripId/items/:itemId/files/:fileId', (req, res) => {
    const { itemId } = requireItem(req);
    run('DELETE FROM files WHERE id = ? AND item_id = ?', String(req.params.fileId), itemId);
    res.status(204).end();
  });

  const signedIn: RequestHandler = (req, _res, next) => {
    currentUser(req);
    next();
  };

  /** Reads the barcode in a photo or screenshot of a boarding pass. Nothing is stored. */
  app.post('/scan', signedIn, upload, async (req, res) => {
    const data = uploaded(req);
    const type = fileType(data);
    if (type !== 'image/jpeg' && type !== 'image/png') {
      throw new HttpError(400, 'Use a photo or screenshot of the boarding pass');
    }
    res.json({ codes: await readBoardingPasses(data) });
  });

  // ---- Passengers of a trip ----

  app.post('/trips/:tripId/passengers', (req, res) => {
    const { user, tripId } = requireRole(req, 'editor');
    const body = schemas.passenger.parse(req.body);
    if ('personId' in body) addPerson(tripId, body.personId, user.id);
    else addFellow(tripId, body.userId, user.id);
    res.status(204).end();
  });

  const onTrip = (tripId: string, passengerId: string) => {
    const passenger = get('SELECT * FROM passengers WHERE id = ? AND trip_id = ?', passengerId, tripId);
    if (!passenger) throw new HttpError(404, 'This passenger is no longer on the trip');
    return passenger as Row & { id: string; user_id: string | null };
  };
  const roleOf = (tripId: string, userId: string | null) =>
    userId && (get('SELECT role FROM members WHERE trip_id = ? AND user_id = ?', tripId, userId)?.role as Role | undefined);

  /** Takes away access for good: an old invitation or trip code must not let them back in. */
  function endAccess(tripId: string, userId: string) {
    run('DELETE FROM members WHERE trip_id = ? AND user_id = ?', tripId, userId);
    run('DELETE FROM invites WHERE trip_id = ? AND email = (SELECT email FROM users WHERE id = ?)', tripId, userId);
    run('UPDATE trips SET join_code = NULL WHERE id = ?', tripId);
  }

  function removePassenger(id: string) {
    // The amounts of a custom split no longer add up without them.
    run(
      `UPDATE item_passengers SET share = NULL
       WHERE item_id IN (SELECT item_id FROM item_passengers WHERE passenger_id = ?)`,
      id,
    );
    run('DELETE FROM passengers WHERE id = ?', id);
  }

  app.delete('/trips/:tripId/passengers/:passengerId', (req, res) => {
    const { role, tripId } = requireRole(req, 'editor');
    const passenger = onTrip(tripId, String(req.params.passengerId));
    const access = roleOf(tripId, passenger.user_id);
    if (access && role !== 'owner') throw new HttpError(403, 'Only the trip owner can remove someone who can open the trip');
    transaction(db, () => {
      // The owner can plan a trip without travelling on it.
      if (passenger.user_id && access !== 'owner') endAccess(tripId, passenger.user_id);
      removePassenger(passenger.id);
    });
    res.status(204).end();
  });

  app.put('/trips/:tripId/passengers/:passengerId/budget', (req, res) => {
    const { tripId } = requireRole(req, 'editor');
    const { budget } = schemas.passengerBudget.parse(req.body);
    run('UPDATE passengers SET budget = ? WHERE id = ?', budget, onTrip(tripId, String(req.params.passengerId)).id);
    res.status(204).end();
  });

  /** Sets what a passenger with an account may do. Someone without access gets an invitation. */
  app.put('/trips/:tripId/passengers/:passengerId/access', (req, res) => {
    const { user, tripId } = requireRole(req, 'owner');
    const { role } = schemas.access.parse(req.body);
    const { id, user_id: userId } = onTrip(tripId, String(req.params.passengerId));
    if (!userId) throw new HttpError(400, 'This passenger does not use Tripboard yet. Invite them by email.');
    const current = roleOf(tripId, userId);
    if (current === 'owner') throw new HttpError(400, 'The trip owner always has full access');
    transaction(db, () => {
      if (role === null) return endAccess(tripId, userId);
      if (current) return run('UPDATE members SET role = ? WHERE trip_id = ? AND user_id = ?', role, tripId, userId);
      return run(
        `INSERT INTO invites (id, trip_id, email, role, invited_by, passenger_id)
         SELECT ?, ?, email, ?, ?, ? FROM users WHERE id = ?
         ON CONFLICT (trip_id, email) DO UPDATE SET role = excluded.role`,
        randomUUID(), tripId, role, user.id, id, userId,
      );
    });
    res.status(204).end();
  });

  // ---- People in a profile ----

  app.get('/people', (req, res) => {
    const user = currentUser(req);
    const people = all(
      // A connected person keeps their own details up to date, so read theirs.
      `SELECT p.id, p.user_id AS userId, COALESCE(u.name, p.name) AS name, ${PERSON_COLUMNS},
         (SELECT a.id FROM avatars a WHERE a.person_id = d.id) AS avatar
       FROM people p
       LEFT JOIN users u ON u.id = p.user_id
       JOIN people d ON d.id = CASE WHEN p.user_id IS NULL THEN p.id
         ELSE (SELECT s.id FROM people s WHERE s.owner_id = p.user_id AND s.user_id = p.user_id) END
       WHERE p.owner_id = ? ORDER BY name`,
      user.id,
    );
    res.json({
      me: people.find((p) => p.userId === user.id),
      people: people.filter((p) => p.userId !== user.id),
      /** People who let the caller into a trip and are not in their profile yet. */
      fellows: all(
        `SELECT u.id, u.name, (SELECT a.id FROM avatars a JOIN people s ON s.id = a.person_id
           WHERE s.owner_id = u.id AND s.user_id = u.id) AS avatar
         FROM users u WHERE u.id IN (${FELLOWS})
           AND u.id NOT IN (SELECT user_id FROM people WHERE owner_id = ? AND user_id IS NOT NULL)
         ORDER BY u.name`,
        user.id,
        user.id,
      ),
      sentRequests: all('SELECT id, email FROM person_requests WHERE from_user = ? ORDER BY email', user.id),
      sharedWith: all(
        `SELECT u.id, u.name FROM people p JOIN users u ON u.id = p.owner_id
         WHERE p.user_id = ? AND p.owner_id != ? ORDER BY u.name`,
        user.id,
        user.id,
      ),
    });
  });

  function updatePerson(id: SQLInputValue, body: z.infer<typeof schemas.person>) {
    run(
      `UPDATE people SET name = ?, phone = ?, email = ?, birth_date = ?, nationality = ?, passport_number = ?,
         passport_expiry = ?, frequent_flyer = ?, notes = ? WHERE id = ?`,
      body.name, body.phone, body.email, body.birthDate, body.nationality, body.passportNumber,
      body.passportExpiry, body.frequentFlyer, body.notes, id,
    );
  }

  app.put('/me', (req, res) => {
    const user = currentUser(req);
    const body = schemas.person.parse(req.body);
    transaction(db, () => {
      updatePerson(get('SELECT id FROM people WHERE owner_id = ? AND user_id = ?', user.id, user.id)!.id!, body);
      run('UPDATE users SET name = ? WHERE id = ?', body.name, user.id);
      run('UPDATE passengers SET name = ? WHERE user_id = ?', body.name, user.id);
    });
    res.status(204).end();
  });

  app.post('/people', (req, res) => {
    const user = currentUser(req);
    const body = schemas.person.parse(req.body);
    const id = randomUUID();
    transaction(db, () => {
      run('INSERT INTO people (id, owner_id, name) VALUES (?, ?, ?)', id, user.id, body.name);
      updatePerson(id, body);
    });
    res.status(201).json({ id });
  });

  app.put('/people/:personId', (req, res) => {
    const user = currentUser(req);
    const body = schemas.person.parse(req.body);
    const id = String(req.params.personId);
    if (!get('SELECT 1 FROM people WHERE id = ? AND owner_id = ? AND user_id IS NULL', id, user.id)) {
      throw new HttpError(404, 'You can only change passengers you filled in yourself');
    }
    transaction(db, () => {
      updatePerson(id, body);
      run('UPDATE passengers SET name = ? WHERE person_id = ?', body.name, id);
    });
    res.status(204).end();
  });

  app.delete('/people/:personId', (req, res) => {
    const user = currentUser(req);
    run(
      'DELETE FROM people WHERE id = ? AND owner_id = ? AND (user_id IS NULL OR user_id != owner_id)',
      String(req.params.personId),
      user.id,
    );
    res.status(204).end();
  });

  /** The caller's own entry, or someone they filled in themselves. */
  function ownPerson(req: Request) {
    const user = currentUser(req);
    const person = get(
      'SELECT id FROM people WHERE id = ? AND owner_id = ? AND (user_id IS NULL OR user_id = owner_id)',
      String(req.params.personId),
      user.id,
    );
    if (!person) throw new HttpError(404, 'You can only change the photo of people you filled in yourself');
    return person.id!;
  }
  const canChangePerson: RequestHandler = (req, _res, next) => {
    ownPerson(req);
    next();
  };

  app.put('/people/:personId/avatar', canChangePerson, express.raw({ type: () => true, limit: MAX_AVATAR }), (req, res) => {
    const data = uploaded(req);
    if (fileType(data) !== 'image/jpeg') throw new HttpError(400, 'Use a photo');
    // A new id every time, so that phones do not keep showing the old photo.
    run(
      `INSERT INTO avatars VALUES (?, ?, ?)
       ON CONFLICT (person_id) DO UPDATE SET id = excluded.id, data = excluded.data`,
      randomUUID(), ownPerson(req), data,
    );
    res.status(204).end();
  });

  app.delete('/people/:personId/avatar', (req, res) => {
    run('DELETE FROM avatars WHERE person_id = ?', ownPerson(req));
    res.status(204).end();
  });

  /** Ids are random and only given to people who share a trip or a profile. */
  app.get('/avatars/:avatarId', (req, res) => {
    currentUser(req);
    const avatar = get('SELECT data FROM avatars WHERE id = ?', String(req.params.avatarId));
    if (!avatar) throw new HttpError(404, 'This photo was replaced');
    res.set({
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=31536000, immutable',
    });
    res.send(Buffer.from(avatar.data as Uint8Array));
  });

  /** Stops someone from seeing the caller's travel details. */
  app.delete('/me/shared-with/:userId', (req, res) => {
    const user = currentUser(req);
    if (req.params.userId === user.id) throw new HttpError(400, 'This is your own profile');
    run('DELETE FROM people WHERE owner_id = ? AND user_id = ?', String(req.params.userId), user.id);
    res.status(204).end();
  });

  app.post('/people/requests', (req, res) => {
    const user = currentUser(req);
    const { email } = schemas.personRequest.parse(req.body);
    if (email === user.email) throw new HttpError(400, 'You are already in your own profile');
    const connected = get(
      'SELECT 1 FROM people p JOIN users u ON u.id = p.user_id WHERE p.owner_id = ? AND u.email = ?',
      user.id,
      email,
    );
    if (connected) throw new HttpError(409, 'This person is already in your profile');
    // The answer is the same whether or not the email has an account.
    run('INSERT INTO person_requests VALUES (?, ?, ?) ON CONFLICT DO NOTHING', randomUUID(), user.id, email);
    res.status(204).end();
  });

  app.delete('/people/requests/:requestId', (req, res) => {
    const user = currentUser(req);
    run('DELETE FROM person_requests WHERE id = ? AND from_user = ?', String(req.params.requestId), user.id);
    res.status(204).end();
  });

  app.post('/people/requests/:requestId/accept', (req, res) => {
    const user = currentUser(req);
    transaction(db, () => {
      const request = get(
        'SELECT * FROM person_requests WHERE id = ? AND email = ?',
        String(req.params.requestId),
        user.email,
      );
      if (!request) throw new HttpError(404, 'This request is no longer available');
      run(
        'INSERT INTO people (id, owner_id, user_id, name) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
        randomUUID(),
        request.from_user!,
        user.id,
        user.name!,
      );
      run('DELETE FROM person_requests WHERE id = ?', request.id!);
    });
    res.status(204).end();
  });

  app.post('/people/requests/:requestId/decline', (req, res) => {
    const user = currentUser(req);
    run('DELETE FROM person_requests WHERE id = ? AND email = ?', String(req.params.requestId), user.email);
    res.status(204).end();
  });

  // ---- Places in the world ----

  app.get('/geo', signedIn, (req, res) => {
    res.json({ results: search(String(req.query.q ?? '').slice(0, 80), req.query.airports === '1') });
  });

  app.get('/geo/airports', signedIn, (req, res) => {
    res.json({ results: findAirports(String(req.query.codes ?? '').split(',').slice(0, 20)) });
  });

  app.get('/visits', (req, res) => {
    const user = currentUser(req);
    res.json({ visits: all('SELECT id, name, country, lat, lng FROM visits WHERE user_id = ? ORDER BY name', user.id) });
  });

  app.post('/visits', (req, res) => {
    const user = currentUser(req);
    const body = schemas.visit.parse(req.body);
    run(
      'INSERT INTO visits VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      randomUUID(), user.id, body.name, body.country, body.lat, body.lng,
    );
    res.status(204).end();
  });

  app.delete('/visits/:visitId', (req, res) => {
    const user = currentUser(req);
    run('DELETE FROM visits WHERE id = ? AND user_id = ?', String(req.params.visitId), user.id);
    res.status(204).end();
  });

  // ---- Sharing ----

  app.post('/trips/:tripId/invites', (req, res) => {
    const { user, tripId } = requireRole(req, 'owner');
    const body = schemas.invite.parse(req.body);
    const already = get(
      'SELECT 1 FROM members m JOIN users u ON u.id = m.user_id WHERE m.trip_id = ? AND u.email = ?',
      tripId,
      body.email,
    );
    if (already) throw new HttpError(409, 'This person is already on the trip');
    if (body.passengerId && onTrip(tripId, body.passengerId).user_id) {
      throw new HttpError(409, 'This passenger already uses Tripboard');
    }
    // The answer is the same whether or not the email has an account.
    run(
      `INSERT INTO invites VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(trip_id, email) DO UPDATE SET role = excluded.role, passenger_id = excluded.passenger_id`,
      randomUUID(),
      tripId,
      body.email,
      body.role,
      user.id,
      body.passengerId,
    );
    res.status(204).end();
  });

  app.delete('/trips/:tripId/invites/:inviteId', (req, res) => {
    const { tripId } = requireRole(req, 'owner');
    run('DELETE FROM invites WHERE id = ? AND trip_id = ?', req.params.inviteId, tripId);
    res.status(204).end();
  });

  app.post('/invites/:inviteId/accept', (req, res) => {
    const user = currentUser(req);
    const tripId = transaction(db, () => {
      const invite = get('SELECT * FROM invites WHERE id = ? AND email = ?', req.params.inviteId, user.email);
      if (!invite) throw new HttpError(404, 'This invitation is no longer available');
      run(
        `INSERT INTO members (trip_id, user_id, role) VALUES (?, ?, ?)
         ON CONFLICT DO UPDATE SET role = excluded.role WHERE role = 'viewer'`,
        invite.trip_id!,
        user.id,
        invite.role!,
      );
      // Whoever was filled in by hand becomes this person, with their costs and tickets.
      const already = get('SELECT 1 FROM passengers WHERE trip_id = ? AND user_id = ?', invite.trip_id!, user.id);
      if (invite.passenger_id && !already) {
        run('UPDATE passengers SET user_id = ?, name = ? WHERE id = ? AND user_id IS NULL', user.id, user.name!, invite.passenger_id);
      }
      addPassenger(invite.trip_id as string, user.name!, user.id);
      run('DELETE FROM invites WHERE id = ?', invite.id!);
      return invite.trip_id;
    });
    res.json({ tripId });
  });

  app.post('/invites/:inviteId/decline', (req, res) => {
    const user = currentUser(req);
    run('DELETE FROM invites WHERE id = ? AND email = ?', req.params.inviteId, user.email);
    res.status(204).end();
  });

  /** Creates the trip's join code, replacing any earlier one. */
  app.post('/trips/:tripId/join-code', (req, res) => {
    const { tripId } = requireRole(req, 'owner');
    const joinCode = newJoinCode();
    run('UPDATE trips SET join_code = ? WHERE id = ?', joinCode, tripId);
    res.json({ joinCode });
  });

  app.delete('/trips/:tripId/join-code', (req, res) => {
    const { tripId } = requireRole(req, 'owner');
    run('UPDATE trips SET join_code = NULL WHERE id = ?', tripId);
    res.status(204).end();
  });

  app.post('/join', limited(), (req, res) => {
    const user = currentUser(req);
    const { code } = schemas.join.parse(req.body);
    const trip = get('SELECT id FROM trips WHERE join_code = ?', code);
    if (!trip) throw new HttpError(404, 'No trip uses this code. Check it with your friend.');
    // Codes travel through group chats, so they only grant read access.
    const added = run(
      `INSERT INTO members (trip_id, user_id, role) VALUES (?, ?, 'viewer') ON CONFLICT DO NOTHING`,
      trip.id!,
      user.id,
    );
    run('UPDATE members SET hidden = 0 WHERE trip_id = ? AND user_id = ?', trip.id!, user.id);
    if (added.changes > 0) addPassenger(trip.id as string, user.name!, user.id);
    res.json({ tripId: trip.id });
  });

  /** Leaves a trip. Costs stay with the passenger, so the sums of the others do not change. */
  app.delete('/trips/:tripId/members/me', (req, res) => {
    const { user, role, tripId } = requireRole(req, 'viewer');
    if (role === 'owner') throw new HttpError(400, 'The owner cannot leave. Delete the trip instead.');
    run('DELETE FROM members WHERE trip_id = ? AND user_id = ?', tripId, user.id);
    res.status(204).end();
  });

  app.use((_req, _res) => {
    throw new HttpError(404, 'Not found');
  });

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: error.issues[0]?.message ?? 'Invalid request' });
    } else if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message });
    } else if (error?.type === 'entity.too.large') {
      res.status(413).json({ error: 'The file is larger than 10 MB' });
    } else if (typeof error?.status === 'number' && error.status < 500) {
      res.status(error.status).json({ error: 'Invalid request' });
    } else {
      console.error(error);
      res.status(500).json({ error: 'Something went wrong on the server' });
    }
  };
  app.use(onError);

  return app;
}
