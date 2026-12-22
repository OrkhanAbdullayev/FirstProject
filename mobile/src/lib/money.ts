export const CURRENCIES = [
  'USD', 'EUR', 'GBP', 'AZN', 'TRY', 'GEL', 'RUB', 'UAH', 'KZT', 'UZS', 'AED', 'SAR',
  'CHF', 'PLN', 'CZK', 'HUF', 'SEK', 'NOK', 'DKK', 'JPY', 'KRW', 'CNY', 'INR', 'THB',
  'SGD', 'AUD', 'NZD', 'CAD', 'MXN', 'BRL', 'ILS', 'EGP',
];

const NO_DECIMALS = new Set(['JPY', 'KRW']);
const decimals = (currency: string) => (NO_DECIMALS.has(currency) ? 0 : 2);

/** The amount as typed into a field: "1234.50". */
export function amountText(minor: number, currency: string) {
  return (minor / 10 ** decimals(currency)).toFixed(decimals(currency));
}

/** "1,234.50 EUR" */
export function formatMoney(minor: number, currency: string) {
  const [whole = '0', fraction] = amountText(minor, currency).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return `${fraction ? `${grouped}.${fraction}` : grouped} ${currency}`;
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
