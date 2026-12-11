import createClient from 'openapi-fetch';

import { errorFromResponse, networkError } from './errors';
import type { paths } from './schema';

/** Typed from the backend's OpenAPI document. Run `npm run types` after the API changes. */
export const api = createClient<paths>({
  baseUrl: window.location.origin,
  // Looked up on each call, so that tests can replace it.
  fetch: (request) => globalThis.fetch(request),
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
