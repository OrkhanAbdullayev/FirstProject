import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, messageOf } from './api';
import type { MyInvite, Trip, TripSummary } from './types';

// While a screen is open it checks for friends' changes this often.
const POLL_MS = 15_000;

export const useTrips = () =>
  useQuery({
    queryKey: ['trips'],
    queryFn: () => api<{ trips: TripSummary[]; invites: MyInvite[] }>('GET', '/trips'),
    refetchInterval: POLL_MS,
  });

export const useTrip = (id: string) =>
  useQuery({
    queryKey: ['trip', id],
    queryFn: () => api<Trip>('GET', `/trips/${id}`),
    refetchInterval: POLL_MS,
  });

/** Runs a change on the server, then refreshes what is on screen. */
export function useAction<Args extends unknown[], Result>(action: (...args: Args) => Promise<Result>) {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (args: Args) => action(...args),
    onSuccess: () => client.invalidateQueries(),
  });
  return {
    /** Resolves to true on success; a failure is reported through `error`. */
    run: (...args: Args) => mutation.mutateAsync(args).then(() => true, () => false),
    busy: mutation.isPending,
    error: mutation.error ? messageOf(mutation.error) : null,
  };
}
