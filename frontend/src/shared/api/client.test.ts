import { describe, expect, it, vi } from 'vitest';

import { shouldRetry } from '@/app/queryClient';

import { api, unwrap } from './client';
import { ApiError } from './errors';

function answer(status: number, body: string, type = 'application/json') {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(body, { status, headers: { 'Content-Type': type } }));
}

async function failure(): Promise<ApiError> {
  const error: unknown = await unwrap(api.GET('/health/ready')).catch((reason: unknown) => reason);
  if (!(error instanceof ApiError)) throw new Error('expected an ApiError');
  return error;
}

describe('unwrap', () => {
  it('returns the data of a successful request', async () => {
    const body = { status: 'ok', database: 'ok', redis: 'ok' };
    answer(200, JSON.stringify(body));
    expect(await unwrap(api.GET('/health/ready'))).toEqual(body);
  });

  it('keeps everything the API says about an error', async () => {
    const fields = { title: 'Заповни це поле.' };
    const body = { code: 'invalid', message: 'Перевір введені дані.', fields, request_id: 'r-1' };
    answer(422, JSON.stringify({ error: body }));
    expect(await failure()).toMatchObject({
      status: 422,
      code: 'invalid',
      message: 'Перевір введені дані.',
      fields,
      requestId: 'r-1',
    });
  });

  it('survives an error page from a proxy', async () => {
    answer(502, '<html>Bad gateway</html>', 'text/html');
    expect(await failure()).toMatchObject({ status: 502, code: 'unavailable' });
  });

  it('reports a lost connection', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await failure()).toMatchObject({ status: 0, code: 'network' });
  });
});

describe('shouldRetry', () => {
  const error = (status: number, code = 'x') => new ApiError(status, { code, message: '' });

  it('repeats temporary failures twice', () => {
    expect(shouldRetry(0, error(503))).toBe(true);
    expect(shouldRetry(1, error(0, 'network'))).toBe(true);
    expect(shouldRetry(2, error(503))).toBe(false);
  });

  it('never repeats a refusal or a programming error', () => {
    expect(shouldRetry(0, error(403))).toBe(false);
    expect(shouldRetry(0, new TypeError('bug'))).toBe(false);
  });
});
