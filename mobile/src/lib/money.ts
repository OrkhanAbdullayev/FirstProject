import { CURRENCIES } from '../data/currencies.ts';

const DECIMALS = new Map(CURRENCIES.map(([code, , digits]) => [code, digits]));
const decimals = (currency: string) => DECIMALS.get(currency) ?? 2;

/** The amount as typed into a field: "1234.50". */
export function amountText(minor: number, currency: string) {
  return (minor / 10 ** decimals(currency)).toFixed(decimals(currency));
}

/** "1,234.50 EUR", or "1,234 EUR" when it is a whole amount. */
export function formatMoney(minor: number, currency: string) {
  const [whole = '0', fraction] = amountText(minor, currency).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return `${Number(fraction ?? 0) > 0 ? `${grouped}.${fraction}` : grouped} ${currency}`;
}

/**
 * Reads an amount typed with either decimal mark, since phone keyboards offer
 * the one of the user's region. Returns null when it is not a valid amount.
 */
export function parseMoney(text: string, currency: string) {
  const places = decimals(currency);
  const match = /^(\d{1,10})(?:[.,](\d*))?$/.exec(text.replace(/\s/g, ''));
  if (!match) return null;
  const fraction = match[2] ?? '';
  if (fraction.length > places) return null;
  return Number(match[1]) * 10 ** places + Number(fraction.padEnd(places, '0') || 0);
}

/**
 * Reads the amounts typed for each person. One empty field gets what is left,
 * so the last amount never has to be worked out. Returns text to correct it.
 */
export function readShares(ids: string[], typed: Record<string, string>, total: number, currency: string) {
  const shares: Record<string, number> = {};
  const empty = ids.filter((id) => !typed[id]?.trim());
  for (const id of ids) {
    if (empty.includes(id)) continue;
    const amount = parseMoney(typed[id]!, currency);
    if (amount === null) return 'Enter each part as a number, like 45 or 45.50';
    shares[id] = amount;
  }
  const left = total - Object.values(shares).reduce((sum, amount) => sum + amount, 0);
  if (left < 0) return `The parts are ${formatMoney(-left, currency)} more than the total`;
  if (empty.length === 0 && left > 0) return `${formatMoney(left, currency)} is not assigned to anyone yet`;
  if (empty.length > 1 && left > 0) return 'Enter a part for each person';
  empty.forEach((id, i) => (shares[id] = i === 0 ? left : 0));
  return shares;
}
