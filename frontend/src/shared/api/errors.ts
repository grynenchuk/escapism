interface ErrorBody {
  code: string;
  message: string;
  fields?: Record<string, string>;
  request_id?: string | null;
}

/** Every failed request becomes one of these. `message` is in Ukrainian and may be shown as it is. */
export class ApiError extends Error {
  override name = 'ApiError';
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly requestId: string | null;

  constructor(status: number, body: ErrorBody, options?: ErrorOptions) {
    super(body.message, options);
    this.status = status;
    this.code = body.code;
    this.fields = body.fields ?? {};
    this.requestId = body.request_id ?? null;
  }
}

export function networkError(cause: unknown): ApiError {
  const body = { code: 'network', message: 'Немає зв’язку. Перевір інтернет і спробуй ще раз.' };
  return new ApiError(0, body, { cause });
}

export function errorFromResponse(status: number, body: unknown): ApiError {
  if (isErrorResponse(body)) return new ApiError(status, body.error);
  // Not from the API: a proxy answered instead of it.
  return new ApiError(status, {
    code: 'unavailable',
    message: 'Сервіс тимчасово недоступний. Спробуй трохи згодом.',
  });
}

function isErrorResponse(body: unknown): body is { error: ErrorBody } {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false;
  const { error } = body;
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  );
}
