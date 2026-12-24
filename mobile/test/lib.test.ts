import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, daysBetween, formatDate, formatRange, monthGrid, parseTime, tripStatus, typeTime } from '../src/lib/dates.ts';
import { amountText, formatMoney, parseMoney, readShares } from '../src/lib/money.ts';
import { matchPassenger, parseBoardingPass } from '../src/lib/boardingPass.ts';
import { flag, placesVisited, project } from '../src/lib/geo.ts';
import { arrange, buildPlan, canChange, dayRoutes, nameInLink, summarize, tripToAddTo, type PlanStop } from '../src/lib/plan.ts';
import type { Activity, Destination, Stay, Transport, Trip, TripSummary } from '../src/lib/types.ts';

test('dates', () => {
  assert.equal(addDays('2027-03-27', 2), '2027-03-29');
  assert.equal(daysBetween('2027-12-30', '2028-01-02'), 3);
  assert.equal(formatDate('2027-04-02', '2027-01-01'), 'Fri 2 Apr');
  assert.equal(formatDate('2027-04-02', '2026-01-01'), 'Fri 2 Apr 2027');
  assert.equal(formatRange('2027-04-01', '2027-04-08'), '1–8 Apr 2027');
  assert.equal(formatRange('2027-03-28', '2027-04-03'), '28 Mar – 3 Apr 2027');
  assert.equal(formatRange('2027-12-28', '2028-01-03'), '28 Dec 2027 – 3 Jan 2028');
});

test('month grid starts on Monday', () => {
  const february = monthGrid(2027, 2); // 1 Feb 2027 is a Monday
  assert.equal(february.length, 4);
  assert.equal(february[0]![0], '2027-02-01');
  assert.equal(february[3]![6], '2027-02-28');
  const august = monthGrid(2027, 8); // 1 Aug 2027 is a Sunday
  assert.deepEqual(august[0], [null, null, null, null, null, null, '2027-08-01']);
});

test('time input', () => {
  assert.equal(parseTime('9:05'), '09:05');
  assert.equal(parseTime('905'), '09:05');
  assert.equal(parseTime('2130'), '21:30');
  assert.deepEqual(['1', '14', '143', '1430', '9', '905', '14:'].map(typeTime), ['1', '14', '14:3', '14:30', '09', '09:05', '14']);
  for (const bad of ['', '9', '25:00', '1260', 'abc']) assert.equal(parseTime(bad), null);
});

test('trip status', () => {
  const at = (now: string) => tripStatus('2027-04-01', '2027-04-08', now).label;
  assert.equal(at('2027-03-31'), 'Tomorrow');
  assert.equal(at('2027-03-20'), 'In 12 days');
  assert.equal(at('2027-04-01'), 'Day 1 of 8');
  assert.equal(at('2027-04-08'), 'Day 8 of 8');
  assert.equal(at('2027-04-09'), 'Finished');
});

test('money', () => {
  assert.equal(parseMoney('12.5', 'EUR'), 1250);
  assert.equal(parseMoney('12,50', 'EUR'), 1250);
  assert.equal(parseMoney('1 200', 'EUR'), 120000);
  assert.equal(parseMoney('19.99', 'EUR'), 1999);
  assert.equal(parseMoney('500', 'JPY'), 500);
  for (const bad of ['', '-5', '1.234', 'abc', '1.2.3']) assert.equal(parseMoney(bad, 'EUR'), null);
  assert.equal(parseMoney('5.5', 'JPY'), null);
  assert.equal(parseMoney('1.234', 'KWD'), 1234);
  assert.equal(formatMoney(1000, 'HUF'), '10 HUF');
  assert.equal(formatMoney(123456789, 'EUR'), '1,234,567.89 EUR');
  assert.equal(formatMoney(1234, 'JPY'), '1,234 JPY');
  assert.equal(parseMoney(amountText(1999, 'EUR'), 'EUR'), 1999);
});

const COMMON = {
  title: '', date: null, time: null, endDate: null, endTime: null, address: '', bookingRef: '', notes: '',
  price: null, extras: [], paidBy: null, paidOn: null, passengerIds: [], done: false, files: [],
  link: '', paidEach: false, shares: null, mine: true,
};
const ride = (id: string, more: Partial<Transport>): Transport => ({
  ...COMMON, id, kind: 'transport', mode: 'train', carUse: null, origin: 'A', destination: 'B',
  carrier: '', number: '', seat: '', route: 'direct', stops: [], ...more,
});
const visit = (id: string, more: Partial<Activity> = {}): Activity => ({
  ...COMMON, id, title: id, kind: 'activity', type: 'sight', ...more,
});
const stay = (id: string, more: Partial<Stay>): Stay => ({ ...COMMON, id, title: id, kind: 'stay', room: '', ...more });
const DATES = { startDate: '2027-04-01', endDate: '2027-04-03' };
const label = (s: PlanStop) => (s.kind === 'activity' ? s.item.id : `${s.kind} ${s.item.id}`);

test('the plan merges everything in time order', () => {
  const plan = buildPlan({
    ...DATES,
    items: [
      ride('night', { date: '2027-04-01', time: '21:10', endDate: '2027-04-02', endTime: '08:50' }),
      ride('day', { date: '2027-04-03', time: '10:00', endDate: '2027-04-03', endTime: '12:00' }),
      stay('hotel', { date: '2027-04-02', time: '14:00', endDate: '2027-04-03' }),
      visit('anytime', { date: '2027-04-02' }),
      visit('early', { date: '2027-04-02', time: '07:00' }),
      visit('unplanned'),
      visit('late', { date: '2027-04-09', time: '09:00' }),
    ],
  });
  assert.deepEqual(plan.map((d) => [d.number, d.stops.map(label), d.nights.map((n) => n.id)]), [
    [1, ['departure night'], []],
    [2, ['early', 'arrival night', 'check-in hotel', 'anytime'], ['hotel']],
    [3, ['departure day', 'check-out hotel'], []],
    [null, ['late'], []],
  ]);
});

test('activities without a day are spread around what is planned', () => {
  const items = [
    ride('in', { date: '2027-04-01', time: '09:00', endTime: '12:30' }),
    ride('out', { date: '2027-04-03', time: '14:00' }),
    visit('fixed', { date: '2027-04-02', time: '10:30' }),
    visit('a'),
    visit('b'),
    visit('c'),
    visit('Dinner', { type: 'meal' }),
    visit('seen', { done: true }),
  ];
  const { placed, left } = arrange({ ...DATES, items }, '2027-01-01');
  assert.equal(left, 0);
  assert.deepEqual(placed.map((p) => [p.id, p.date, p.time]), [
    ['a', '2027-04-01', '15:00'], // After landing at 12:30.
    ['b', '2027-04-03', '10:00'], // Well before leaving at 14:00.
    ['c', '2027-04-01', '16:30'],
    ['Dinner', '2027-04-02', '19:00'],
  ]);
  assert.deepEqual(arrange({ ...DATES, items }, '2028-01-01'), { placed: [], left: 4 });
});

test('routes of a day', () => {
  const trip = {
    ...DATES,
    destinations: [{ name: 'Tbilisi', country: 'GE', lat: 0, lng: 0 }],
    items: [
      ride('in', { mode: 'plane', origin: 'Baku (GYD)', destination: 'Tbilisi (TBS)', date: '2027-04-01', time: '09:00' }),
      stay('Hotel', { address: 'Rustaveli 1', date: '2027-04-01', endDate: '2027-04-03' }),
      visit('Baths', { date: '2027-04-02', time: '16:00' }),
      visit('Fort', { date: '2027-04-02', time: '10:00' }),
      ride('out', { origin: 'Tbilisi', destination: 'Baku', date: '2027-04-03', time: '20:00', endDate: '2027-04-04' }),
    ],
  };
  const routes = buildPlan(trip).map((day) =>
    dayRoutes(trip, day).map(({ url }) => {
      const { searchParams: q } = new URL(url);
      return [q.get('origin'), q.get('waypoints'), q.get('destination')];
    }),
  );
  assert.deepEqual(routes, [
    [['TBS airport', null, 'Hotel, Rustaveli 1']],
    [['Hotel, Rustaveli 1', 'Fort, Tbilisi|Baths, Tbilisi', 'Hotel, Rustaveli 1']],
    [['Hotel, Rustaveli 1', null, 'Tbilisi train station']],
    [],
  ]);
});

const passengers = ['ann', 'bob', 'cem'].map((id) => ({ id, name: id, userId: null, personId: null, avatar: null, budget: null }));

test('costs count once, by category and by passenger', () => {
  const result = summarize({
    budget: 1000,
    passengers: passengers.map((p) => (p.id === 'cem' ? { ...p, budget: 500 } : p)),
    items: [
      ride('train', { price: 90, extras: [{ label: 'Luggage', amount: 10 }], paidBy: 'ann' }),
      visit('dinner', { type: 'meal', price: 50, paidBy: 'bob', passengerIds: ['ann', 'bob'], shares: { ann: 40, bob: 10 } }),
      visit('museum', { price: 20, paidEach: true, passengerIds: ['ann', 'bob'] }),
      visit('unknown payer', { price: 3 }),
      visit('free'),
    ],
  });
  assert.deepEqual([result.total, result.budget], [173, 2500]);
  assert.deepEqual(result.byCategory.map((c) => [c.category, c.amount]), [['transport', 100], ['food', 50], ['activities', 23]]);
  assert.deepEqual(result.byPassenger.map((p) => [p.id, p.paid, p.spent, p.limit, p.balance]), [
    ['ann', 110, 85, 1000, 26],
    ['bob', 60, 54, 1000, 7],
    ['cem', 0, 34, 500, -33],
  ]);
  assert.deepEqual(result.debts, [
    { from: 'cem', to: 'ann', amount: 26 },
    { from: 'cem', to: 'bob', amount: 7 },
  ]);
});

test('parts typed for each person', () => {
  const read = (typed: Record<string, string>) => readShares(['a', 'b', 'c'], typed, 1000, 'EUR');
  assert.deepEqual(read({ a: '5', b: '3' }), { a: 500, b: 300, c: 200 });
  assert.deepEqual(read({ a: '5', b: '5' }), { a: 500, b: 500, c: 0 });
  assert.deepEqual(read({ a: '10' }), { a: 1000, b: 0, c: 0 });
  for (const bad of [{ a: '5' }, { a: '11' }, { a: '1', b: '1', c: '1' }, { a: 'x' }] as Record<string, string>[]) assert.equal(typeof read(bad), 'string');
});

test('who may change what', () => {
  const rights = (role: Trip['role'], mine: boolean) => canChange({ role }, visit('x', { mine }));
  assert.deepEqual([rights('viewer', true), rights('contributor', false), rights('contributor', true), rights('editor', false)], [false, false, true, true]);
});

test('the trip to add to', () => {
  const trip = (id: string, startDate: string, endDate: string, more = {}) => ({ id, startDate, endDate, role: 'owner' as const, hidden: false, ...more });
  const trips = [
    trip('next', '2027-05-01', '2027-05-03'),
    trip('now', '2027-04-01', '2027-04-08'),
    trip('hidden', '2027-03-30', '2027-04-08', { hidden: true }),
    trip('read only', '2027-03-31', '2027-04-08', { role: 'viewer' }),
    trip('over', '2027-01-01', '2027-01-08'),
  ];
  assert.equal(tripToAddTo(trips, '2027-04-08')?.id, 'now');
  assert.equal(tripToAddTo(trips, '2027-04-09')?.id, 'next');
  assert.equal(tripToAddTo(trips, '2028-01-01'), null);
  assert.equal(nameInLink('https://www.google.com/maps/place/Narikala+Fortress/@41.6,44.8,17z'), 'Narikala Fortress');
  assert.equal(nameInLink('https://maps.app.goo.gl/abc'), null);
});

test('boarding passes', () => {
  const one = parseBoardingPass('M1ABDULLAYEV/ORKHANMR EX7K2QP GYDTBSJ2 0225 091Y012A0025 100', '2027-03-20');
  assert.deepEqual(one, {
    name: 'ABDULLAYEV/ORKHANMR',
    bookingRef: 'X7K2QP',
    legs: [{ from: 'GYD', to: 'TBS', number: 'J2 225', date: '2027-04-01', seat: '12A' }],
  });
  // Two legs, the first followed by 5 characters of airline data.
  const two = parseBoardingPass(
    'M2SMITH/JANE          EABC123 GYDISTTK 0335 003C003F0010 105ABCDEABC123 ISTFCOTK 1861 004C010A0011 100',
    '2026-12-23',
  );
  assert.deepEqual(two?.legs.map((l) => [l.from, l.to, l.number, l.date, l.seat]), [
    ['GYD', 'IST', 'TK 335', '2027-01-03', '3F'],
    ['IST', 'FCO', 'TK 1861', '2027-01-04', '10A'],
  ]);
  for (const other of ['', 'https://example.com', 'M1', '4006381333931']) assert.equal(parseBoardingPass(other, '2027-01-01'), null);

  const people = ['Orkhan', 'Leyla Abdullayeva'].map((name) => ({ id: name, name, userId: null, personId: null, avatar: null, budget: null }));
  assert.equal(matchPassenger('ABDULLAYEV/ORKHANMR', people)?.name, 'Orkhan');
  assert.equal(matchPassenger('SMITH/JANE', people), null);
});

test('places visited', () => {
  const trip = (startDate: string, ...destinations: Destination[]) =>
    ({ id: '', name: '', role: 'owner', hidden: false, passengers: [], startDate, endDate: startDate, currency: 'EUR', budget: null, destinations }) as TripSummary;
  const at = (name: string, country: string | null) => ({ name, country, lat: 0, lng: 0 });
  const result = placesVisited(
    [trip('2026-01-01', at('Tbilisi', 'GE'), at('Batumi', 'GE'), at('Village', null)), trip('2027-01-01', at('Rome', 'IT'))],
    [{ id: 'v', ...at('Tbilisi', 'GE'), country: 'GE' }, { id: 'w', ...at('Paris', 'FR'), country: 'FR' }],
    '2026-06-01',
  );
  assert.deepEqual(result.map((c) => [c.code, c.cities.map((x) => x.name)]), [['GE', ['Tbilisi', 'Batumi']], ['FR', ['Paris']]]);
  assert.equal(flag('AZ'), '🇦🇿');
  const baku = project(40.409, 49.867);
  assert.deepEqual([Math.round(baku.x), Math.round(baku.y)], [628, 156]);
});
