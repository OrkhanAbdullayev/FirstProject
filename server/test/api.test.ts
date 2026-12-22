import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { openDb } from '../src/db.ts';

let base = '';
const db = openDb(':memory:');
const server = createApp(db, { attemptLimit: 1000 }).listen(0);

before(() => {
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.close();
  server.closeAllConnections();
});

async function call(method: string, path: string, token = '', body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

let count = 0;
async function person(name: string) {
  const email = `${name.toLowerCase()}${++count}@example.com`;
  const res = await call('POST', '/auth/register', '', { name, email, password: 'correct horse' });
  assert.equal(res.status, 201);
  return { email, token: res.body.token as string, id: res.body.user.id as string };
}

const TRIP = {
  name: 'Spring in Georgia',
  destination: 'Tbilisi',
  startDate: '2027-04-01',
  endDate: '2027-04-08',
  currency: 'GEL',
  budget: 100000,
};
const TICKET = {
  mode: 'train',
  origin: 'Baku',
  destination: 'Tbilisi',
  departsAt: '2027-04-01T21:10',
  arrivesAt: '2027-04-02T08:50',
  carrier: 'ADY',
  number: '38',
  seat: '4A',
  bookingRef: 'X7K2',
  notes: '',
};
const PLACE = { name: 'Narikala', address: 'Old town', notes: '', day: '2027-04-02', time: '10:00', visited: false };

async function newTrip(token: string) {
  const res = await call('POST', '/trips', token, TRIP);
  assert.equal(res.status, 201);
  return res.body.id as string;
}

test('login checks the password and logout ends the session', async () => {
  const ann = await person('Ann');
  assert.equal((await call('POST', '/auth/login', '', { email: ann.email, password: 'nope nope' })).status, 400);
  assert.equal((await call('POST', '/auth/login', '', { email: 'no@example.com', password: 'x' })).status, 400);
  const login = await call('POST', '/auth/login', '', {
    email: ` ${ann.email.toUpperCase()} `,
    password: 'correct horse',
  });
  assert.equal(login.status, 200);
  assert.equal((await call('POST', '/auth/logout', login.body.token)).status, 204);
  assert.equal((await call('GET', '/trips', login.body.token)).status, 401);
  assert.equal((await call('GET', '/trips', ann.token)).status, 200);
  const again = await call('POST', '/auth/register', '', { name: 'B', email: ann.email, password: 'correct horse' });
  assert.equal(again.status, 409);
});

test('tickets, places and expenses can be added, changed and deleted', async () => {
  const ann = await person('Ann');
  const id = await newTrip(ann.token);
  const expense = { title: 'Dinner', amount: 4550, category: 'food', date: '2027-04-02', paidBy: ann.id };
  const ticketId = (await call('POST', `/trips/${id}/tickets`, ann.token, TICKET)).body.id;
  const placeId = (await call('POST', `/trips/${id}/places`, ann.token, PLACE)).body.id;
  const expenseId = (await call('POST', `/trips/${id}/expenses`, ann.token, expense)).body.id;
  assert.equal((await call('PUT', `/trips/${id}/places/${placeId}`, ann.token, { ...PLACE, visited: true })).status, 204);

  const trip = (await call('GET', `/trips/${id}`, ann.token)).body;
  assert.deepEqual(trip.tickets, [{ id: ticketId, ...TICKET }]);
  assert.deepEqual(trip.places, [{ id: placeId, ...PLACE, visited: true }]);
  assert.deepEqual(trip.expenses, [{ id: expenseId, ...expense, paidByName: 'Ann' }]);

  assert.equal((await call('PUT', `/trips/${id}`, ann.token, { ...TRIP, currency: 'EUR' })).status, 409);
  assert.equal((await call('DELETE', `/trips/${id}/expenses/${expenseId}`, ann.token)).status, 204);
  assert.equal((await call('PUT', `/trips/${id}`, ann.token, { ...TRIP, currency: 'EUR' })).status, 204);
  assert.equal((await call('PUT', `/trips/${id}/expenses/${expenseId}`, ann.token, expense)).status, 404);
});

test('invalid input is rejected with a readable message', async () => {
  const ann = await person('Ann');
  const bob = await person('Bob');
  const id = await newTrip(ann.token);
  const bad: [string, object][] = [
    ['/trips', { ...TRIP, endDate: '2027-03-01' }],
    ['/trips', { ...TRIP, startDate: '2027-02-30' }],
    ['/trips', { ...TRIP, endDate: '2029-01-01' }],
    [`/trips/${id}/tickets`, { ...TICKET, mode: 'boat' }],
    [`/trips/${id}/tickets`, { ...TICKET, departsAt: '2027-04-01T25:00' }],
    [`/trips/${id}/places`, { ...PLACE, day: null }],
    [`/trips/${id}/expenses`, { title: 'x', amount: 1.5, category: 'food', date: '2027-04-01', paidBy: ann.id }],
    [`/trips/${id}/expenses`, { title: 'x', amount: 5, category: 'food', date: '2027-04-01', paidBy: bob.id }],
  ];
  for (const [path, body] of bad) {
    const res = await call('POST', path, ann.token, body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(typeof res.body.error, 'string');
  }
});

test('an invited friend accepts and gets exactly the role they were given', async () => {
  const ann = await person('Ann');
  const bob = await person('Bob');
  const eve = await person('Eve');
  const id = await newTrip(ann.token);
  assert.equal((await call('GET', `/trips/${id}`, bob.token)).status, 404);

  await call('POST', `/trips/${id}/invites`, ann.token, { email: bob.email, role: 'viewer' });
  const invite = (await call('GET', '/trips', bob.token)).body.invites[0];
  assert.equal(invite.tripName, TRIP.name);
  assert.equal(invite.invitedBy, 'Ann');
  assert.equal((await call('POST', `/invites/${invite.id}/accept`, eve.token)).status, 404);
  assert.equal((await call('POST', `/invites/${invite.id}/accept`, bob.token)).body.tripId, id);

  assert.equal((await call('GET', `/trips/${id}`, bob.token)).body.role, 'viewer');
  assert.equal((await call('POST', `/trips/${id}/tickets`, bob.token, TICKET)).status, 403);
  await call('PUT', `/trips/${id}/members/${bob.id}`, ann.token, { role: 'editor' });
  assert.equal((await call('POST', `/trips/${id}/tickets`, bob.token, TICKET)).status, 201);
  assert.equal((await call('POST', `/trips/${id}/invites`, bob.token, { email: eve.email, role: 'editor' })).status, 403);
  assert.equal((await call('DELETE', `/trips/${id}/members/${ann.id}`, bob.token)).status, 403);
  assert.equal((await call('DELETE', `/trips/${id}`, bob.token)).status, 403);

  assert.equal((await call('DELETE', `/trips/${id}/members/${bob.id}`, ann.token)).status, 204);
  assert.equal((await call('GET', `/trips/${id}`, bob.token)).status, 404);
});

test('a join code adds a viewer, is hidden from members and can be replaced', async () => {
  const ann = await person('Ann');
  const bob = await person('Bob');
  const id = await newTrip(ann.token);
  const { joinCode } = (await call('POST', `/trips/${id}/join-code`, ann.token)).body;
  const typed = `${joinCode.slice(0, 4).toLowerCase()}-${joinCode.slice(4)}`;
  assert.equal((await call('POST', '/join', bob.token, { code: typed })).body.tripId, id);
  const seen = (await call('GET', `/trips/${id}`, bob.token)).body;
  assert.equal(seen.role, 'viewer');
  assert.equal(seen.joinCode, null);

  // Using one's own code must not demote the owner.
  await call('POST', '/join', ann.token, { code: joinCode });
  assert.equal((await call('GET', `/trips/${id}`, ann.token)).body.role, 'owner');

  await call('POST', `/trips/${id}/join-code`, ann.token);
  assert.equal((await call('POST', '/join', bob.token, { code: joinCode })).status, 404);
  await call('DELETE', `/trips/${id}/join-code`, ann.token);
  assert.equal((await call('POST', '/join', bob.token, { code: '' })).status, 404);
});

test('items cannot be reached through another trip', async () => {
  const ann = await person('Ann');
  const eve = await person('Eve');
  const annTrip = await newTrip(ann.token);
  const eveTrip = await newTrip(eve.token);
  const ticketId = (await call('POST', `/trips/${annTrip}/tickets`, ann.token, TICKET)).body.id;
  assert.equal((await call('PUT', `/trips/${eveTrip}/tickets/${ticketId}`, eve.token, TICKET)).status, 404);
  await call('DELETE', `/trips/${eveTrip}/tickets/${ticketId}`, eve.token);
  assert.equal((await call('GET', `/trips/${annTrip}`, ann.token)).body.tickets.length, 1);
});

test('deleting an account removes own trips but keeps expenses on shared ones', async () => {
  const ann = await person('Ann');
  const bob = await person('Bob');
  const annTrip = await newTrip(ann.token);
  const bobTrip = await newTrip(bob.token);
  for (const [trip, owner, guest] of [[annTrip, ann, bob], [bobTrip, bob, ann]] as const) {
    const { joinCode } = (await call('POST', `/trips/${trip}/join-code`, owner.token)).body;
    await call('POST', '/join', guest.token, { code: joinCode });
  }
  await call('PUT', `/trips/${annTrip}/members/${bob.id}`, ann.token, { role: 'editor' });
  await call('POST', `/trips/${annTrip}/expenses`, bob.token, {
    title: 'Taxi', amount: 900, category: 'transport', date: '2027-04-01', paidBy: bob.id,
  });

  assert.equal((await call('POST', '/me/delete', bob.token, { password: 'wrong pass' })).status, 400);
  assert.equal((await call('POST', '/me/delete', bob.token, { password: 'correct horse' })).status, 204);
  assert.equal((await call('GET', '/trips', bob.token)).status, 401);
  assert.equal((await call('GET', `/trips/${bobTrip}`, ann.token)).status, 404);
  const { expenses } = (await call('GET', `/trips/${annTrip}`, ann.token)).body;
  assert.equal(expenses[0].amount, 900);
  assert.equal(expenses[0].paidBy, null);
});

test('password attempts are rate limited', async () => {
  const strict = createApp(db, { attemptLimit: 2 }).listen(0);
  await new Promise((resolve) => strict.once('listening', resolve));
  const url = `http://127.0.0.1:${(strict.address() as AddressInfo).port}/auth/login`;
  const statuses: number[] = [];
  for (let i = 0; i < 3; i++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.com', password: 'guess' }),
    });
    statuses.push(res.status);
  }
  strict.close();
  strict.closeAllConnections();
  assert.deepEqual(statuses, [400, 400, 429]);
});
