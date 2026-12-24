import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, ApiError, messageOf } from './api';
import { forgetFiles } from './files';
import { updateWidget } from './widget';
import type { ExpenseTrip, GeoResult, Home, People, Trip, Visit } from './types';

// While a screen is open it checks for friends' changes this often.
const POLL_MS = 15_000;

/** Removes the copy of a trip that the person may no longer see. */
function forgetTrip(client: QueryClient, id: string) {
  const trip = client.getQueryData<Trip>(['trip', id]);
  if (trip) forgetFiles(trip.items.flatMap((item) => item.files));
  client.removeQueries({ queryKey: ['trip', id], type: 'inactive' });
}

export function useTrips() {
  const client = useQueryClient();
  return useQuery({
    queryKey: ['trips'],
    queryFn: async () => {
      const home = await api<Home>('GET', '/trips');
      const allowed = new Set(home.trips.map((t) => t.id));
      for (const { queryKey } of client.getQueryCache().findAll({ queryKey: ['trip'], type: 'inactive' })) {
        const id = queryKey[1] as string;
        if (!allowed.has(id)) forgetTrip(client, id);
      }
      try {
        updateWidget(home.trips);
      } catch {
        // The widget is an extra. The list of trips has to work without it.
      }
      return home;
    },
    refetchInterval: POLL_MS,
  });
}

export function useTrip(id: string) {
  const client = useQueryClient();
  return useQuery({
    queryKey: ['trip', id],
    queryFn: async () => {
      try {
        return await api<Trip>('GET', `/trips/${id}`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          const trip = client.getQueryData<Trip>(['trip', id]);
          if (trip) forgetFiles(trip.items.flatMap((item) => item.files));
        }
        throw error;
      }
    },
    refetchInterval: POLL_MS,
  });
}

/** Costs of every trip together. */
export const useExpenses = () =>
  useQuery({
    queryKey: ['expenses'],
    queryFn: async () => (await api<{ trips: ExpenseTrip[] }>('GET', '/expenses')).trips,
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
