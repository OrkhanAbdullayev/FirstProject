import { COUNTRIES } from '../data/countries.ts';
import { MAP } from '../data/world.ts';
import type { Destination, TripSummary, Visit } from './types.ts';

export const countryName = (code: string) => COUNTRIES[code] ?? code;

/** The flag emoji of a two-letter country code. */
export const flag = (code: string) =>
  String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));

export const destinationNames = (destinations: Destination[]) => destinations.map((d) => d.name).join(', ');

/** Position on the world map, which is drawn in the Natural Earth projection. */
export function project(lat: number, lng: number) {
  const l = (lng * Math.PI) / 180;
  const p = (lat * Math.PI) / 180;
  const p2 = p * p;
  const p4 = p2 * p2;
  const x = l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
  const y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
  return { x: MAP.x + MAP.scale * x, y: MAP.y - MAP.scale * y };
}

export interface CountryVisited {
  code: string;
  cities: (Destination & { visitId: string | null })[];
}

/** Everywhere someone has been: trips that have started, plus places added by hand. */
export function placesVisited(trips: TripSummary[], visits: Visit[], now: string): CountryVisited[] {
  const countries = new Map<string, CountryVisited>();
  const add = (place: Destination, visitId: string | null) => {
    if (!place.country) return;
    const country = countries.get(place.country) ?? { code: place.country, cities: [] };
    if (!country.cities.some((c) => c.name === place.name)) country.cities.push({ ...place, visitId });
    countries.set(place.country, country);
  };
  for (const trip of trips) if (trip.startDate <= now) trip.destinations.forEach((d) => add(d, null));
  for (const { id, ...place } of visits) add(place, id);
  return [...countries.values()].sort(
    (a, b) => b.cities.length - a.cities.length || (countryName(a.code) < countryName(b.code) ? -1 : 1),
  );
}
