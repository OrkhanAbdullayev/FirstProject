import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, messageOf } from './api';
import type { GeoResult, Home, People, Trip, Visit } from './types';

// While a screen is open it checks for friends' changes this often.
const POLL_MS = 15_000;

export const useTrips = () =>
  useQuery({
    queryKey: ['trips'],
    queryFn: () => api<Home>('GET', '/trips'),
    refetchInterval: POLL_MS,
  });

export const useTrip = (id: string) =>
  useQuery({
    queryKey: ['trip', id],
    queryFn: () => api<Trip>('GET', `/trips/${id}`),
    refetchInterval: POLL_MS,
  });

/** The signed-in person's own details and the passengers in their profile. */
export const usePeople = () => useQuery({ queryKey: ['people'], queryFn: () => api<People>('GET', '/people') });

export const useVisits = () =>
  useQuery({
    queryKey: ['visits'],
    queryFn: async () => (await api<{ visits: Visit[] }>('GET', '/visits')).visits,
  });

export const useGeoSearch = (query: string, airports: boolean) =>
  useQuery({
    queryKey: ['geo', query, airports],
    queryFn: async () =>
      (await api<{ results: GeoResult[] }>('GET', `/geo?q=${encodeURIComponent(query)}${airports ? '&airports=1' : ''}`)).results,
    enabled: query.length > 1,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });

/** Runs a change on the server, then refreshes what is on screen. */
export function useAction<Args extends unknown[], Result>(action: (...args: Args) => Promise<Result>) {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (args: Args) => action(...args),
    // Searches do not change, so they are left alone.
    onSuccess: () => client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'geo' }),
  });
  return {
    /** Resolves to true on success; a failure is reported through `error`. */
    run: (...args: Args) => mutation.mutateAsync(args).then(() => true, () => false),
    busy: mutation.isPending,
    error: mutation.error ? messageOf(mutation.error) : null,
  };
}
