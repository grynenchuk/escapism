import type { ReactNode, SubmitEvent } from 'react';

import { ApiError } from '@/shared/api/errors';
import { Notice } from '@/shared/components/Notice';

/** The message for one field, as the API named it. */
export function fieldError(error: unknown, name: string): string | undefined {
  return error instanceof ApiError ? error.fields[name] : undefined;
}

/** A refusal that is not about one field, or a lost connection. */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  if (error instanceof ApiError && Object.keys(error.fields).length > 0) {
    return <Notice tone="error" title="Перевір позначені поля." />;
  }
  const message = error instanceof Error ? error.message : 'Сталася помилка. Спробуй ще раз.';
  return <Notice tone="error" title={message} />;
}

/** Reads a submitted form as plain strings. */
export function formValues(event: SubmitEvent<HTMLFormElement>): Record<string, string> {
  event.preventDefault();
  const values: Record<string, string> = {};
  new FormData(event.currentTarget).forEach((value, key) => {
    if (typeof value === 'string') values[key] = value;
  });
  return values;
}

export function Form({
  onSubmit,
  label,
  children,
}: {
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <form aria-label={label} noValidate onSubmit={onSubmit} className="mt-8 grid max-w-md gap-5">
      {children}
    </form>
  );
}
