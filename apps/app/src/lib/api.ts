import type { ApiError as ApiErrorBody } from '@hacktok/shared';
import { Platform } from 'react-native';
import { sessionCookie } from './auth-client';
import { API_URL } from './config';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type Options = { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; json?: unknown };
const API_TIMEOUT_MS = 30_000;

/** Calls the HackTok API. Throws ApiError with the server's message on failure. */
export async function api<T>(path: string, { method = 'GET', json }: Options = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  const cookie = await sessionCookie();
  if (cookie) headers.cookie = cookie;
  if (json !== undefined) headers['content-type'] = 'application/json';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: json === undefined ? undefined : JSON.stringify(json),
      credentials: Platform.OS === 'web' ? 'include' : 'omit',
      signal: controller.signal,
    });
    if (res.status === 204) return undefined as T;
    let body: (T & Partial<ApiErrorBody>) | null;
    try {
      body = (await res.json()) as T & Partial<ApiErrorBody>;
    } catch (e) {
      if (controller.signal.aborted) throw e;
      body = null;
    }
    if (!res.ok) throw new ApiError(body?.error ?? `Request failed (${res.status})`, res.status);
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (controller.signal.aborted) {
      throw new ApiError('The server took too long to respond. Please try again.', 0);
    }
    throw new ApiError("Can't reach HackTok. Check your connection.", 0);
  } finally {
    clearTimeout(timeout);
  }
}
