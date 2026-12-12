import createClient from 'openapi-fetch';

import { errorFromResponse, networkError } from './errors';
import type { paths } from './schema';

/** The API refuses changes that do not carry it, so other sites cannot act in a signed-in person's name. */
export const SITE_HEADER = { 'X-Requested-With': 'escapism' } as const;

const REFRESH = '/api/v1/auth/refresh';
let refreshing: Promise<boolean> | null = null;

/** Renews the session once, however many requests found it expired at the same moment. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= globalThis
    .fetch(
      new Request(new URL(REFRESH, window.location.origin), {
        method: 'POST',
        headers: SITE_HEADER,
      }),
    )
    .then((response) => response.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/**
 * The access cookie lives fifteen minutes. When a request is refused because it expired, the session is renewed
 * and the request repeated once. Requests about signing in are left alone: their 401 means what it says.
 */
async function fetchWithRefresh(request: Request): Promise<Response> {
  const again = request.clone();
  const response = await globalThis.fetch(request);
  if (response.status !== 401 || new URL(request.url).pathname.startsWith('/api/v1/auth/'))
    return response;
  return (await refreshSession()) ? globalThis.fetch(again) : response;
}

/** Typed from the backend's OpenAPI document. Run `npm run types` after the API changes. */
export const api = createClient<paths>({
  baseUrl: window.location.origin,
  headers: SITE_HEADER,
  // Looked up on each call, so that tests can replace it.
  fetch: fetchWithRefresh,
});

interface Result<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/** Waits for a request and returns its data, or throws an ApiError. */
export async function unwrap<T>(request: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await request;
  } catch (cause) {
    throw networkError(cause);
  }
  if (!result.response.ok) throw errorFromResponse(result.response.status, result.error);
  return result.data as T;
}
