import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, daysBetween, formatDate, formatRange, monthGrid, parseTime, tripStatus } from '../src/lib/dates.ts';
import { amountText, formatMoney, parseMoney } from '../src/lib/money.ts';
import { buildPlan, summarize } from '../src/lib/plan.ts';
import type { Expense, Place, Ticket } from '../src/lib/types.ts';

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
  assert.equal(formatMoney(123456789, 'EUR'), '1,234,567.89 EUR');
  assert.equal(formatMoney(1234, 'JPY'), '1,234 JPY');
  assert.equal(parseMoney(amountText(1999, 'EUR'), 'EUR'), 1999);
});

const ticket = (id: string, departsAt: string, arrivesAt: string | null): Ticket => ({
  id, departsAt, arrivesAt, mode: 'train', origin: 'A', destination: 'B',
  carrier: '', number: '', seat: '', bookingRef: '', notes: '',
});
const place = (id: string, day: string | null, time: string | null): Place => ({
  id, day, time, name: id, address: '', notes: '', visited: false,
});

test('the plan merges tickets and places in time order', () => {
  const plan = buildPlan({
    startDate: '2027-04-01',
    endDate: '2027-04-03',
    tickets: [ticket('night', '2027-04-01T21:10', '2027-04-02T08:50'), ticket('day', '2027-04-03T10:00', '2027-04-03T12:00')],
    places: [place('anytime', '2027-04-02', null), place('early', '2027-04-02', '07:00'), place('unplanned', null, null), place('late', '2027-04-09', '09:00')],
  });
  const seen = plan.map((d) => [d.number, d.stops.map((s) => (s.kind === 'place' ? s.place.id : `${s.kind} ${s.ticket.id}`))]);
  assert.deepEqual(seen, [
    [1, ['departure night']],
    [2, ['early', 'arrival night', 'anytime']],
    [3, ['departure day']],
    [null, ['late']],
  ]);
});

test('expense summary', () => {
  const expense = (amount: number, category: Expense['category'], paidBy: string | null): Expense => ({
    id: '', title: '', amount, category, date: '2027-04-01', paidBy, paidByName: paidBy,
  });
  const result = summarize([expense(100, 'food', 'Ann'), expense(300, 'stay', 'Bob'), expense(50, 'food', 'Ann'), expense(1, 'food', null)]);
  assert.equal(result.total, 451);
  assert.deepEqual(result.byCategory, [{ category: 'stay', amount: 300 }, { category: 'food', amount: 151 }]);
  assert.deepEqual(result.byPerson.map((p) => [p.name, p.amount]), [['Bob', 300], ['Ann', 150], ['Former member', 1]]);
});
