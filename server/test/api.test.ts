import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';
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
  destinations: [{ name: 'Tbilisi', country: 'GE', lat: 41.694, lng: 44.834 }],
  startDate: '2027-04-01',
  endDate: '2027-04-08',
  currency: 'GEL',
  budget: 100000,
};
const BASE = {
  title: '', date: null, time: null, endDate: null, endTime: null, address: '', bookingRef: '', notes: '',
  price: null, extras: [], paidBy: null, paidOn: null, passengerIds: [], done: false,
};
const TICKET = {
  ...BASE, kind: 'transport', mode: 'train', carUse: null, origin: 'Baku', destination: 'Tbilisi',
  date: '2027-04-01', time: '21:10', endDate: '2027-04-02', endTime: '08:50',
  carrier: 'ADY', number: '38', seat: '4A', bookingRef: 'X7K2', route: 'direct', stops: [],
};
const PLACE = { ...BASE, kind: 'activity', type: 'sight', title: 'Narikala', date: '2027-04-02', time: '10:00' };
const PDF = Buffer.from('%PDF-1.4 test');

const getTrip = async (id: string, token: string) => (await call('GET', `/trips/${id}`, token)).body;

async function upload(path: string, token: string, data: Buffer | Uint8Array, type = 'application/octet-stream') {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': type, authorization: `Bearer ${token}` },
    body: new Uint8Array(data),
  });
  return { status: res.status, body: JSON.parse(await res.text()) };
}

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

test('one item carries its booking, cost, passengers and files', async () => {
  const ann = await person('Ann');
  const id = await newTrip(ann.token);
  const passenger = (await getTrip(id, ann.token)).passengers[0];
  assert.deepEqual([passenger.name, passenger.userId], ['Ann', ann.id]);

  const item = {
    ...TICKET,
    price: 12050,
    extras: [{ label: 'Luggage', amount: 1500 }],
    paidBy: passenger.id,
    paidOn: '2027-01-05',
    passengerIds: [passenger.id],
    route: 'connecting',
    stops: [{ place: 'Ganja', arrives: '02:10', departs: null, number: '12' }],
  };
  const itemId = (await call('POST', `/trips/${id}/items`, ann.token, item)).body.id;
  assert.deepEqual((await getTrip(id, ann.token)).items, [{ id: itemId, ...item, files: [] }]);

  const added = await upload(`/trips/${id}/items/${itemId}/files?name=..%2Fticket.pdf`, ann.token, PDF);
  assert.equal(added.status, 201);
  const [file] = (await getTrip(id, ann.token)).items[0].files;
  assert.deepEqual(file, { id: added.body.id, name: '..ticket.pdf', type: 'application/pdf', size: PDF.length });
  const got = await fetch(`${base}/trips/${id}/files/${file.id}`, { headers: { authorization: `Bearer ${ann.token}` } });
  assert.equal(got.headers.get('content-type'), 'application/pdf');
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), PDF);

  // Editing keeps the files; a cost locks the currency.
  assert.equal((await call('PUT', `/trips/${id}/items/${itemId}`, ann.token, { ...item, route: 'direct' })).status, 204);
  const saved = (await getTrip(id, ann.token)).items[0];
  assert.deepEqual([saved.stops, saved.files.length], [[], 1]);
  assert.equal((await call('PUT', `/trips/${id}`, ann.token, { ...TRIP, currency: 'EUR' })).status, 409);

  assert.equal((await call('DELETE', `/trips/${id}/items/${itemId}`, ann.token)).status, 204);
  assert.equal((await call('GET', `/trips/${id}/files/${file.id}`, ann.token)).status, 404);
  assert.equal((await call('PUT', `/trips/${id}`, ann.token, { ...TRIP, currency: 'EUR' })).status, 204);
  assert.equal((await call('PUT', `/trips/${id}/items/${itemId}`, ann.token, item)).status, 404);
});

test('times are optional, and an expense can become transport', async () => {
  const ann = await person('Ann');
  const id = await newTrip(ann.token);
  const itemId = (await call('POST', `/trips/${id}/items`, ann.token, {
    kind: 'expense', category: 'other', title: 'Tickets', price: 500,
  })).body.id;
  const moved = { kind: 'transport', mode: 'ferry', title: 'Tickets', price: 500 };
  assert.equal((await call('PUT', `/trips/${id}/items/${itemId}`, ann.token, moved)).status, 204);
  const [item] = (await getTrip(id, ann.token)).items;
  assert.deepEqual([item.kind, item.mode, item.category, item.time], ['transport', 'ferry', undefined, null]);

  await call('PUT', `/trips/${id}/items/${itemId}/done`, ann.token, { done: true });
  await call('POST', `/trips/${id}/schedule`, ann.token, { items: [{ id: itemId, date: '2027-04-03', time: '13:00' }] });
  const [planned] = (await getTrip(id, ann.token)).items;
  assert.deepEqual([planned.done, planned.date, planned.time], [true, '2027-04-03', '13:00']);
});

test('invalid input is rejected with a readable message', async () => {
  const ann = await person('Ann');
  const bob = await person('Bob');
  const id = await newTrip(ann.token);
  const other = (await getTrip(await newTrip(bob.token), bob.token)).passengers[0].id;
  const bad: [string, object][] = [
    ['/trips', { ...TRIP, endDate: '2027-03-01' }],
    ['/trips', { ...TRIP, startDate: '2027-02-30' }],
    ['/trips', { ...TRIP, endDate: '2029-01-01' }],
    ['/trips', { ...TRIP, destinations: [] }],
    [`/trips/${id}/items`, { ...TICKET, mode: 'rocket' }],
    [`/trips/${id}/items`, { ...TICKET, time: '25:00' }],
    [`/trips/${id}/items`, { ...TICKET, origin: '' }],
    [`/trips/${id}/items`, { ...TICKET, passengerIds: [other] }],
    [`/trips/${id}/items`, { ...TICKET, paidBy: other }],
    [`/trips/${id}/items`, { ...PLACE, title: '' }],
    [`/trips/${id}/items`, { kind: 'stay', title: 'Hotel', date: '2027-04-05', endDate: '2027-04-04' }],
    [`/trips/${id}/items`, { kind: 'expense', title: 'x', price: 1.5, category: 'other' }],
    [`/trips/${id}/items`, { kind: 'expense', title: 'x', category: 'other' }],
  ];
  for (const [path, body] of bad) {
    const res = await call('POST', path, ann.token, body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(typeof res.body.error, 'string');
  }
  assert.deepEqual((await getTrip(id, ann.token)).items, []);

  const itemId = (await call('POST', `/trips/${id}/items`, ann.token, PLACE)).body.id;
  const files = `/trips/${id}/items/${itemId}/files?name=a.pdf`;
  assert.equal((await upload(files, ann.token, Buffer.from('<script>'), 'application/pdf')).status, 400);
  assert.equal((await upload(files, ann.token, Buffer.alloc(11 * 1024 * 1024))).status, 413);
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
  assert.equal((await call('POST', `/trips/${id}/items`, bob.token, TICKET)).status, 403);
  await call('PUT', `/trips/${id}/members/${bob.id}`, ann.token, { role: 'editor' });
  assert.equal((await call('POST', `/trips/${id}/items`, bob.token, TICKET)).status, 201);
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
  const ticketId = (await call('POST', `/trips/${annTrip}/items`, ann.token, TICKET)).body.id;
  assert.equal((await call('PUT', `/trips/${eveTrip}/items/${ticketId}`, eve.token, TICKET)).status, 404);
  await call('DELETE', `/trips/${eveTrip}/items/${ticketId}`, eve.token);
  assert.equal((await call('GET', `/trips/${annTrip}`, ann.token)).body.items.length, 1);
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
  const paidBy = (await getTrip(annTrip, bob.token)).passengers.find((p: { userId: string }) => p.userId === bob.id).id;
  await call('POST', `/trips/${annTrip}/items`, bob.token, {
    kind: 'expense', title: 'Taxi', price: 900, category: 'other', paidBy,
  });

  assert.equal((await call('POST', '/me/delete', bob.token, { password: 'wrong pass' })).status, 400);
  assert.equal((await call('POST', '/me/delete', bob.token, { password: 'correct horse' })).status, 204);
  assert.equal((await call('GET', '/trips', bob.token)).status, 401);
  assert.equal((await call('GET', `/trips/${bobTrip}`, ann.token)).status, 404);
  const { items, passengers } = await getTrip(annTrip, ann.token);
  assert.deepEqual([items[0].price, items[0].paidBy], [900, paidBy]);
  const former = passengers.find((p: { id: string }) => p.id === paidBy);
  assert.deepEqual([former.name, former.userId], ['Former member', null]);
});

const PERSON = {
  name: 'Mum', phone: '+994501234567', email: 'mum@example.com', birthDate: '1960-02-03', nationality: 'AZ',
  passportNumber: 'C01234567', passportExpiry: '2030-01-01', frequentFlyer: '', notes: '',
};

test('a passenger filled in by hand can join a trip without an account', async () => {
  const ann = await person('Ann');
  const bob = await person('Bob');
  const personId = (await call('POST', '/people', ann.token, PERSON)).body.id;
  const res = await call('POST', '/trips', ann.token, { ...TRIP, personIds: [personId] });
  const id = res.body.id;
  const names = async (token: string) => (await getTrip(id, token)).passengers.map((p: { name: string }) => p.name);
  assert.deepEqual(await names(ann.token), ['Ann', 'Mum']);
  await call('POST', `/trips/${id}/passengers`, ann.token, { personId });
  assert.equal((await names(ann.token)).length, 2);

  await call('PUT', `/people/${personId}`, ann.token, { ...PERSON, name: 'Mother' });
  assert.deepEqual(await names(ann.token), ['Ann', 'Mother']);

  // Friends on the trip see the name and nothing else.
  const { joinCode } = (await call('POST', `/trips/${id}/join-code`, ann.token)).body;
  await call('POST', '/join', bob.token, { code: joinCode });
  const seen = (await getTrip(id, bob.token)).passengers;
  assert.deepEqual(Object.keys(seen[1]).sort(), ['id', 'name', 'personId', 'userId']);
  assert.equal(seen[1].personId, null);
  assert.ok(!JSON.stringify(await getTrip(id, bob.token)).includes(PERSON.passportNumber));
  assert.equal((await call('PUT', `/people/${personId}`, bob.token, PERSON)).status, 404);
  assert.equal((await call('POST', '/trips', bob.token, { ...TRIP, personIds: [personId] })).status, 404);

  // Taking someone off the trip keeps what they paid for.
  const mum = seen[1].id;
  await call('POST', `/trips/${id}/items`, ann.token, { ...PLACE, price: 10, paidBy: mum, passengerIds: [mum] });
  await call('DELETE', `/trips/${id}/passengers/${mum}`, ann.token);
  const [item] = (await getTrip(id, ann.token)).items;
  assert.deepEqual([item.price, item.paidBy, item.passengerIds], [10, null, []]);
});

test('travel details of another user are visible only while they agree', async () => {
  const ann = await person('Ann');
  const bob = await person('Bob');
  const eve = await person('Eve');
  await call('PUT', '/me', bob.token, { ...PERSON, name: 'Bobby' });
  assert.equal((await call('POST', '/people/requests', ann.token, { email: bob.email })).status, 204);
  assert.deepEqual((await call('GET', '/people', ann.token)).body.people, []);

  const [request] = (await call('GET', '/trips', bob.token)).body.personRequests;
  assert.equal(request.name, 'Ann');
  assert.equal((await call('POST', `/people/requests/${request.id}/accept`, eve.token)).status, 404);
  assert.equal((await call('POST', `/people/requests/${request.id}/accept`, ann.token)).status, 404);
  await call('POST', `/people/requests/${request.id}/accept`, bob.token);

  const [seen] = (await call('GET', '/people', ann.token)).body.people;
  assert.deepEqual([seen.name, seen.passportNumber, seen.userId], ['Bobby', PERSON.passportNumber, bob.id]);
  assert.equal((await call('PUT', `/people/${seen.id}`, ann.token, PERSON)).status, 404);
  assert.deepEqual((await call('GET', '/people', bob.token)).body.people, []);

  const id = await newTrip(ann.token);
  await call('POST', `/trips/${id}/passengers`, ann.token, { personId: seen.id });
  const { joinCode } = (await call('POST', `/trips/${id}/join-code`, ann.token)).body;
  await call('POST', '/join', bob.token, { code: joinCode });
  assert.equal((await getTrip(id, ann.token)).passengers.length, 2);

  assert.deepEqual((await call('GET', '/people', bob.token)).body.sharedWith, [{ id: ann.id, name: 'Ann' }]);
  await call('DELETE', `/me/shared-with/${ann.id}`, bob.token);
  assert.deepEqual((await call('GET', '/people', ann.token)).body.people, []);
  assert.equal((await call('GET', '/people', bob.token)).body.me.name, 'Bobby');
});

test('files are private to the trip and viewers cannot add them', async () => {
  const ann = await person('Ann');
  const bob = await person('Bob');
  const id = await newTrip(ann.token);
  const itemId = (await call('POST', `/trips/${id}/items`, ann.token, PLACE)).body.id;
  const path = `/trips/${id}/items/${itemId}/files?name=a.pdf`;
  const fileId = (await upload(path, ann.token, PDF)).body.id;
  assert.equal((await call('GET', `/trips/${id}/files/${fileId}`, bob.token)).status, 404);
  assert.equal((await call('GET', `/trips/${await newTrip(bob.token)}/files/${fileId}`, bob.token)).status, 404);
  const { joinCode } = (await call('POST', `/trips/${id}/join-code`, ann.token)).body;
  await call('POST', '/join', bob.token, { code: joinCode });
  assert.equal((await upload(path, bob.token, PDF)).status, 403);
  assert.equal((await call('DELETE', `/trips/${id}/files/${fileId}`, bob.token)).status, 403);
});

test('places are found by city, country and airport, in several languages', async () => {
  const { token } = await person('Ann');
  const find = async (q: string, extra = '') =>
    (await call('GET', `/geo?q=${encodeURIComponent(q)}${extra}`, token)).body.results;
  assert.deepEqual((await find('tbil'))[0], { name: 'Tbilisi', country: 'GE', lat: 41.694, lng: 44.834, code: null, detail: null });
  for (const q of ['Gürcüstan', 'Грузия', 'Gurcistan']) {
    assert.ok((await find(q)).some((r: { name: string }) => r.name === 'Tbilisi'), q);
  }
  assert.equal((await find('gyd', '&airports=1'))[0].name, 'Baku');
  assert.deepEqual(await find('b'), []);
  const { results } = (await call('GET', '/geo/airports?codes=TBS,XXQ', token)).body;
  assert.deepEqual(results.map((r: { name: string }) => r.name), ['Tbilisi']);
  assert.equal((await call('GET', '/geo?q=baku')).status, 401);

  const city = { name: 'Rome', country: 'IT', lat: 41.9, lng: 12.5 };
  await call('POST', '/visits', token, city);
  await call('POST', '/visits', token, city);
  const { visits } = (await call('GET', '/visits', token)).body;
  assert.equal(visits.length, 1);
  await call('DELETE', `/visits/${visits[0].id}`, token);
  assert.deepEqual((await call('GET', '/visits', token)).body.visits, []);
});

test('the barcode of a boarding pass is read from an image', async () => {
  const { token } = await person('Ann');
  const text = 'M1ABDULLAYEV/ORKHAN   EX7K2QP GYDTBSJ2 0225 091Y012A0025 100';
  prepareZXingModule({
    overrides: { wasmBinary: new Uint8Array(readFileSync('node_modules/zxing-wasm/dist/writer/zxing_writer.wasm')).buffer },
  });
  for (const format of ['PDF417', 'Aztec'] as const) {
    const { image } = await writeBarcode(text, { format, scale: 4 });
    const res = await upload('/scan', token, new Uint8Array(await image!.arrayBuffer()), 'image/png');
    assert.deepEqual(res.body, { codes: [text] }, format);
  }
  assert.equal((await upload('/scan', token, PDF)).status, 400);
  assert.equal((await upload('/scan', 'nobody', PDF)).status, 401);
});

test('a database from the first release keeps its data', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tripboard-'));
  const path = join(dir, 'old.db');
  const old = new DatabaseSync(path);
  old.exec(readFileSync(new URL('./fixtures/v1.sql', import.meta.url), 'utf8'));
  old.close();
  openDb(path).close();
  const migrated = openDb(path); // Opening twice must not migrate twice.

  const items = migrated.prepare(`
    SELECT i.id, kind, title, date, time, end_date, end_time, price, paid_on, done, p.name AS payer, details
    FROM items i LEFT JOIN passengers p ON p.id = i.paid_by ORDER BY i.id`).all() as Record<string, unknown>[];
  assert.deepEqual(
    items.map(({ details, ...i }) => Object.values(i)),
    [
      ['e1', 'activity', 'Dinner', '2027-04-02', null, null, null, 4550, '2027-04-02', 0, 'Ann'],
      ['e2', 'transport', 'Taxi', '2027-04-02', null, null, null, 900, '2027-04-02', 0, 'Bob'],
      ['e3', 'expense', 'Magnet', null, null, null, null, 100, '2027-04-03', 0, null],
      ['k1', 'transport', '', '2027-04-01', '21:10', '2027-04-02', '08:50', null, null, 0, null],
      ['k2', 'transport', '', '2027-04-08', '18:20', null, null, null, null, 0, null],
      ['p1', 'activity', 'Narikala', '2027-04-02', '10:00', null, null, null, null, 1, null],
    ],
  );
  assert.equal(JSON.parse(items[3]!.details as string).seat, '4A');
  const trips = migrated.prepare('SELECT destinations FROM trips ORDER BY id').all() as { destinations: string }[];
  assert.equal(JSON.parse(trips[0]!.destinations)[0].country, 'GE');
  assert.deepEqual(JSON.parse(trips[1]!.destinations), [{ name: "Grandma's village", country: null, lat: null, lng: null }]);
  assert.ok(existsSync(`${path}.before-v2`));
  migrated.close();
  rmSync(dir, { recursive: true });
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
