import { randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import cors from 'cors';
import express, { type ErrorRequestHandler, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { hashPassword, hashToken, newJoinCode, newToken, verifyPassword } from './auth.ts';
import { transaction } from './db.ts';
import * as schemas from './schemas.ts';

type Row = Record<string, SQLInputValue>;
type Role = 'owner' | 'editor' | 'viewer';
const RANK: Record<Role, number> = { viewer: 0, editor: 1, owner: 2 };
const SESSION_MS = 180 * 86_400_000;

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const TRIP_COLUMNS = `t.id, t.name, t.destination, t.start_date AS startDate, t.end_date AS endDate,
  t.currency, t.budget`;

/** The three kinds of trip content share the same create/update/delete routes. */
const ITEMS = {
  tickets: {
    schema: schemas.ticket,
    columns: {
      mode: 'mode',
      origin: 'origin',
      destination: 'destination',
      departsAt: 'departs_at',
      arrivesAt: 'arrives_at',
      carrier: 'carrier',
      number: 'number',
      seat: 'seat',
      bookingRef: 'booking_ref',
      notes: 'notes',
    },
    order: 'departs_at',
  },
  places: {
    schema: schemas.place,
    columns: {
      name: 'name',
      address: 'address',
      notes: 'notes',
      day: 'day',
      time: 'time',
      visited: 'visited',
    },
    order: 'day IS NULL, day, time IS NULL, time, name',
  },
  expenses: {
    schema: schemas.expense,
    columns: {
      title: 'title',
      amount: 'amount',
      category: 'category',
      date: 'date',
      paidBy: 'paid_by',
    },
    order: 'date DESC, rowid DESC',
  },
} as const;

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

  const isMember = (tripId: string, userId: string) =>
    get('SELECT 1 FROM members WHERE trip_id = ? AND user_id = ?', tripId, userId) !== undefined;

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
      run('DELETE FROM users WHERE id = ?', user.id);
    });
    res.status(204).end();
  });

  // ---- Trips ----

  app.get('/trips', (req, res) => {
    const user = currentUser(req);
    res.json({
      trips: all(
        `SELECT ${TRIP_COLUMNS}, m.role,
           (SELECT COUNT(*) FROM members x WHERE x.trip_id = t.id) AS memberCount
         FROM trips t JOIN members m ON m.trip_id = t.id
         WHERE m.user_id = ? ORDER BY t.start_date, t.name`,
        user.id,
      ),
      invites: all(
        `SELECT i.id, i.role, t.name AS tripName, t.destination, t.start_date AS startDate,
           t.end_date AS endDate, u.name AS invitedBy
         FROM invites i JOIN trips t ON t.id = i.trip_id JOIN users u ON u.id = i.invited_by
         WHERE i.email = ? ORDER BY t.start_date`,
        user.email,
      ),
    });
  });

  app.post('/trips', (req, res) => {
    const user = currentUser(req);
    const body = schemas.trip.parse(req.body);
    const id = randomUUID();
    transaction(db, () => {
      run(
        `INSERT INTO trips (id, name, destination, start_date, end_date, currency, budget)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        id,
        body.name,
        body.destination,
        body.startDate,
        body.endDate,
        body.currency,
        body.budget,
      );
      run(`INSERT INTO members VALUES (?, ?, 'owner')`, id, user.id);
    });
    res.status(201).json({ id });
  });

  app.get('/trips/:tripId', (req, res) => {
    const { role, tripId } = requireRole(req, 'viewer');
    const trip = get(`SELECT ${TRIP_COLUMNS}, t.join_code AS joinCode FROM trips t WHERE t.id = ?`, tripId)!;
    const list = (table: keyof typeof ITEMS) => {
      const { columns, order } = ITEMS[table];
      const select = Object.entries(columns).map(([key, column]) => `${column} AS ${key}`);
      return all(`SELECT id, ${select.join(', ')} FROM ${table} WHERE trip_id = ? ORDER BY ${order}`, tripId);
    };
    const members = all(
      `SELECT u.id, u.name, m.role FROM members m JOIN users u ON u.id = m.user_id
       WHERE m.trip_id = ? ORDER BY m.role = 'owner' DESC, u.name`,
      tripId,
    );
    const names = new Map(
      all(
        'SELECT DISTINCT u.id, u.name FROM expenses e JOIN users u ON u.id = e.paid_by WHERE e.trip_id = ?',
        tripId,
      ).map((u) => [u.id, u.name]),
    );
    const isOwner = role === 'owner';
    res.json({
      ...trip,
      joinCode: isOwner ? trip.joinCode : null,
      role,
      members,
      invites: isOwner ? all('SELECT id, email, role FROM invites WHERE trip_id = ? ORDER BY email', tripId) : [],
      tickets: list('tickets'),
      places: list('places').map((p) => ({ ...p, visited: p.visited === 1 })),
      // Includes people who have since left the trip.
      expenses: list('expenses').map((e) => ({ ...e, paidByName: names.get(e.paidBy!) ?? null })),
    });
  });

  app.put('/trips/:tripId', (req, res) => {
    const { tripId } = requireRole(req, 'editor');
    const body = schemas.trip.parse(req.body);
    const current = get('SELECT currency FROM trips WHERE id = ?', tripId)!;
    if (body.currency !== current.currency && get('SELECT 1 FROM expenses WHERE trip_id = ?', tripId)) {
      throw new HttpError(409, 'The currency cannot change once the trip has expenses');
    }
    run(
      `UPDATE trips SET name = ?, destination = ?, start_date = ?, end_date = ?, currency = ?, budget = ?
       WHERE id = ?`,
      body.name,
      body.destination,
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

  // ---- Tickets, places and expenses ----

  for (const [table, { schema, columns }] of Object.entries(ITEMS)) {
    const keys = Object.keys(columns);
    const names = Object.values(columns);

    const values = (req: Request, tripId: string, itemId?: string) => {
      const body = schema.parse(req.body) as Record<string, string | number | boolean | null>;
      if (typeof body.paidBy === 'string' && !isMember(tripId, body.paidBy)) {
        // Someone who has left keeps the expenses they already paid for.
        const unchanged = itemId && get('SELECT 1 FROM expenses WHERE id = ? AND paid_by = ?', itemId, body.paidBy);
        if (!unchanged) throw new HttpError(400, 'Choose who paid from the people on this trip');
      }
      return keys.map((key) => {
        const value = body[key]!;
        return typeof value === 'boolean' ? Number(value) : value;
      });
    };

    app.post(`/trips/:tripId/${table}`, (req, res) => {
      const { tripId } = requireRole(req, 'editor');
      const id = randomUUID();
      run(
        `INSERT INTO ${table} (id, trip_id, ${names.join(', ')}) VALUES (?, ?, ${names.map(() => '?').join(', ')})`,
        id,
        tripId,
        ...values(req, tripId),
      );
      res.status(201).json({ id });
    });

    app.put(`/trips/:tripId/${table}/:itemId`, (req, res) => {
      const { tripId } = requireRole(req, 'editor');
      const updated = run(
        `UPDATE ${table} SET ${names.map((n) => `${n} = ?`).join(', ')} WHERE id = ? AND trip_id = ?`,
        ...values(req, tripId, req.params.itemId),
        req.params.itemId,
        tripId,
      );
      if (updated.changes === 0) throw new HttpError(404, 'This was already deleted');
      res.status(204).end();
    });

    app.delete(`/trips/:tripId/${table}/:itemId`, (req, res) => {
      const { tripId } = requireRole(req, 'editor');
      run(`DELETE FROM ${table} WHERE id = ? AND trip_id = ?`, req.params.itemId, tripId);
      res.status(204).end();
    });
  }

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
    // The answer is the same whether or not the email has an account.
    run(
      `INSERT INTO invites VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(trip_id, email) DO UPDATE SET role = excluded.role`,
      randomUUID(),
      tripId,
      body.email,
      body.role,
      user.id,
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
        `INSERT INTO members VALUES (?, ?, ?)
         ON CONFLICT DO UPDATE SET role = excluded.role WHERE role = 'viewer'`,
        invite.trip_id!,
        user.id,
        invite.role!,
      );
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
    run(`INSERT INTO members VALUES (?, ?, 'viewer') ON CONFLICT DO NOTHING`, trip.id!, user.id);
    res.json({ tripId: trip.id });
  });

  app.put('/trips/:tripId/members/:userId', (req, res) => {
    const { tripId } = requireRole(req, 'owner');
    const { role } = schemas.memberRole.parse(req.body);
    const updated = run(
      `UPDATE members SET role = ? WHERE trip_id = ? AND user_id = ? AND role != 'owner'`,
      role,
      tripId,
      req.params.userId,
    );
    if (updated.changes === 0) throw new HttpError(404, 'This person is no longer on the trip');
    res.status(204).end();
  });

  app.delete('/trips/:tripId/members/:userId', (req, res) => {
    const { user, role, tripId } = requireRole(req, 'viewer');
    const self = req.params.userId === user.id;
    if (!self && role !== 'owner') throw new HttpError(403, 'Only the trip owner can do that');
    if (self && role === 'owner') throw new HttpError(400, 'The owner cannot leave. Delete the trip instead.');
    run('DELETE FROM members WHERE trip_id = ? AND user_id = ?', tripId, String(req.params.userId));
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
