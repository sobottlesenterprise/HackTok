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

/** Calls the HackTok API. Throws ApiError with the server's message on failure. */
export async function api<T>(path: string, { method = 'GET', json }: Options = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  const cookie = await sessionCookie();
  if (cookie) headers.cookie = cookie;
  if (json !== undefined) headers['content-type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: json === undefined ? undefined : JSON.stringify(json),
      credentials: Platform.OS === 'web' ? 'include' : 'omit',
    });
  } catch {
    throw new ApiError("Can't reach HackTok. Check your connection.", 0);
  }
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as (T & Partial<ApiErrorBody>) | null;
  if (!res.ok) throw new ApiError(body?.error ?? `Request failed (${res.status})`, res.status);
  return body as T;
}
