import { readFileSync } from 'node:fs';

type City = [name: string, country: string, lat: number, lng: number];
type Airport = [code: string, name: string, city: string, country: string];

const load = <T>(file: string) => JSON.parse(readFileSync(new URL(`./data/${file}`, import.meta.url), 'utf8')) as T;

/** Lower case without accents, so that "sao paulo" and "ISTANBUL" match. */
export const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('ı', 'i')
    .replaceAll('ə', 'e')
    .trim();

// Both files are sorted by importance: cities by population, airports by size.
const cities = load<City[]>('cities.json').map((city) => ({ city, key: fold(city[0]) }));
const airports = load<Airport[]>('airports.json').map((airport) => ({
  airport,
  city: fold(airport[2]),
  key: fold(airport[1]),
}));
const byCode = new Map(airports.map((a) => [a.airport[0], a.airport]));

// People also search for a country, in the languages the app's users write in.
const countryNames = [...new Set(cities.map((c) => c.city[1]))].map((code) => ({
  code,
  keys: ['en', 'az', 'ru', 'tr'].map((l) => fold(new Intl.DisplayNames(l, { type: 'region' }).of(code) ?? '')),
}));

export interface GeoResult {
  name: string;
  country: string;
  lat: number | null;
  lng: number | null;
  /** Set for airports. */
  code: string | null;
  detail: string | null;
}

const cityResult = ([name, country, lat, lng]: City): GeoResult => ({ name, country, lat, lng, code: null, detail: null });
const airportResult = ([code, detail, city, country]: Airport): GeoResult => ({
  name: city || detail,
  country,
  lat: null,
  lng: null,
  code,
  detail,
});

const LIMIT = 15;

export function search(text: string, withAirports: boolean): GeoResult[] {
  const query = fold(text);
  if (query.length < 2) return [];
  const results: GeoResult[] = [];
  if (withAirports) {
    const exact = byCode.get(query.toUpperCase());
    if (exact) results.push(airportResult(exact));
    results.push(
      ...airports
        .filter((a) => a.airport !== exact && (a.city.startsWith(query) || a.key.startsWith(query)))
        .slice(0, 6)
        .map((a) => airportResult(a.airport)),
    );
  }
  results.push(...cities.filter((c) => c.key.startsWith(query)).slice(0, 8).map((c) => cityResult(c.city)));
  if (query.length > 2) {
    const country = countryNames.find((c) => c.keys.some((k) => k.startsWith(query)));
    if (country) {
      const known = new Set(results.map((r) => `${r.name}|${r.country}`));
      results.push(
        ...cities
          .filter((c) => c.city[1] === country.code && !known.has(`${c.city[0]}|${c.city[1]}`))
          .slice(0, 8)
          .map((c) => cityResult(c.city)),
      );
    }
  }
  return results.slice(0, LIMIT);
}

/** The largest city with exactly this name. */
export function findCity(name: string): GeoResult | null {
  const key = fold(name);
  const found = cities.find((c) => c.key === key);
  return found ? cityResult(found.city) : null;
}

export function findAirports(codes: string[]): GeoResult[] {
  return codes.flatMap((code) => {
    const airport = byCode.get(code.toUpperCase());
    return airport ? [airportResult(airport)] : [];
  });
}
