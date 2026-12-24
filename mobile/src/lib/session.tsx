import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient, type Query } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import * as SecureStore from 'expo-secure-store';
import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import { api, ApiError, setOnExpired, setToken } from './api';
import { clearFiles } from './files';
import { updateWidget } from './widget';
import type { User } from './types';

interface Session {
  token: string;
  user: User;
}

const KEY = 'tripboard.session';
const store = {
  async read(): Promise<Session | null> {
    try {
      const text = Platform.OS === 'web' ? localStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
      return text ? JSON.parse(text) : null;
    } catch {
      return null; // Unreadable, for example after restoring a backup to a new phone.
    }
  },
  async write(session: Session | null) {
    if (Platform.OS === 'web') {
      if (session) localStorage.setItem(KEY, JSON.stringify(session));
      else localStorage.removeItem(KEY);
    } else if (session) await SecureStore.setItemAsync(KEY, JSON.stringify(session));
    else await SecureStore.deleteItemAsync(KEY);
  },
};

// Trips are kept on the phone so tickets stay readable without a connection.
// 'always' makes requests fail fast offline instead of waiting silently.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Not a number of days: a timer over 24.8 days overflows and fires at once.
      gcTime: Infinity,
      networkMode: 'always',
      retry: (count, error) => count < 1 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
    },
    mutations: { networkMode: 'always' },
  },
});
const persistOptions = {
  maxAge: 30 * 86_400_000,
  /** Change this when the shape of a trip changes. */
  buster: '3',
  dehydrateOptions: {
    // By default a failed refresh would remove the saved copy. Keep it unless
    // the server said the trip is gone.
    // Passport details of other people are never written to the phone.
    shouldDehydrateQuery: ({ state, queryKey }: Query) =>
      queryKey[0] !== 'people' &&
      queryKey[0] !== 'geo' &&
      queryKey[0] !== 'expenses' &&
      state.data !== undefined && !(state.error instanceof ApiError && state.error.status === 404),
  },
};
const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'tripboard.trips' });

interface SessionContext {
  ready: boolean;
  user: User | null;
  signIn: (session: Session) => Promise<void>;
  signOut: () => Promise<void>;
  /** Keeps the saved session in step after the name was changed on the server. */
  rename: (name: string) => Promise<void>;
}
const Context = createContext<SessionContext | null>(null);

export function useSession() {
  const value = use(Context);
  if (!value) throw new Error('useSession needs a SessionProvider');
  return value;
}

/** The signed-in user, for screens that are only reachable when signed in. */
export const useUserId = () => useSession().user?.id ?? '';

export function SessionProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const clear = useCallback(async () => {
    setToken(null);
    setUser(null);
    queryClient.clear();
    clearFiles();
    updateWidget([]);
    await Promise.all([store.write(null), persister.removeClient()]);
  }, []);

  useEffect(() => {
    setOnExpired(() => void clear());
    void store.read().then((session) => {
      setToken(session?.token ?? null);
      setUser(session?.user ?? null);
      setReady(true);
    });
  }, [clear]);

  const value = useMemo<SessionContext>(
    () => ({
      ready,
      user,
      async signIn(session) {
        await store.write(session);
        queryClient.clear();
        setToken(session.token);
        setUser(session.user);
      },
      async rename(name) {
        const session = await store.read();
        if (!session) return;
        const renamed = { ...session, user: { ...session.user, name } };
        await store.write(renamed);
        setUser(renamed.user);
      },
      async signOut() {
        // Sign out on the phone even if the server cannot be told right now.
        const ended = api('POST', '/auth/logout').catch(() => {});
        await clear();
        await ended;
      },
    }),
    [ready, user, clear],
  );

  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={{ ...persistOptions, persister }}>
      <Context value={value}>{children}</Context>
    </PersistQueryClientProvider>
  );
}
