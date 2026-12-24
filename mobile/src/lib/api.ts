import Constants from 'expo-constants';
import { Platform } from 'react-native';

const PORT = 4000;

/** In development the API runs on the same computer as the Expo dev server. */
function devUrl() {
  const host =
    Platform.OS === 'web' ? globalThis.location?.hostname : Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:${PORT}`;
}

const BASE = (process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? devUrl() : '')).replace(/\/+$/, '');

export class ApiError extends Error {
  /** HTTP status, or 0 when the server could not be reached. */
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let token: string | null = null;
let onExpired = () => {};

export function setToken(value: string | null) {
  token = value;
}
export function setOnExpired(handler: () => void) {
  onExpired = handler;
}

/** Photos need the session too, because they show who travels with whom. */
export const avatarSource = (id: string) => ({
  uri: `${BASE}/avatars/${id}`,
  headers: { Authorization: `Bearer ${token}` },
});

export const fileRequest = (path: string) => ({
  url: BASE + path,
  headers: { Authorization: `Bearer ${token}` },
});

export async function api<T = void>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  /** An object is sent as JSON, bytes are sent as they are. */
  body?: object | Uint8Array<ArrayBuffer>,
): Promise<T> {
  if (!BASE) throw new ApiError(0, 'This build has no server address. Set EXPO_PUBLIC_API_URL and rebuild.');
  const sent = token;
  const controller = new AbortController();
  const isFile = body instanceof Uint8Array;
  const timer = setTimeout(() => controller.abort(), isFile ? 90_000 : 15_000);
  try {
    const res = await fetch(BASE + path, {
      method,
      signal: controller.signal,
      headers: {
        'Content-Type': isFile ? 'application/octet-stream' : 'application/json',
        ...(sent && { Authorization: `Bearer ${sent}` }),
      },
      body: isFile ? body : body && JSON.stringify(body),
    });
    const text = await res.text();
    if (res.ok) return (text ? JSON.parse(text) : undefined) as T;
    // Ignore a late answer that belongs to a session already replaced.
    if (res.status === 401 && sent && sent === token) onExpired();
    let message = 'Something went wrong. Try again.';
    try {
      message = JSON.parse(text).error ?? message;
    } catch {
      // Not our server's JSON, for example a proxy's error page.
    }
    throw new ApiError(res.status, message);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
  }
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again.';
