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
    return <Notice tone="error" title="Перевір позначені поля." className="is-refused" />;
  }
  const message = error instanceof Error ? error.message : 'Сталася помилка. Спробуй ще раз.';
  return <Notice tone="error" title={message} className="is-refused" />;
}

/** Reads a submitted form as plain strings. */
export function formValues(event: SubmitEvent<HTMLFormElement>): Record<string, string> {
  event.preventDefault();
  return readValues(event.currentTarget);
}

function readValues(form: HTMLFormElement): Record<string, string> {
  const values: Record<string, string> = {};
  new FormData(form).forEach((value, key) => {
    if (typeof value === 'string') values[key] = value;
  });
  return values;
}

export function Form({
  onSubmit,
  onValues,
  label,
  children,
}: {
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
  /** Called on every change, with the form as plain strings. */
  onValues?: (values: Record<string, string>) => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <form
      aria-label={label}
      noValidate
      onSubmit={onSubmit}
      onChange={(event) => {
        onValues?.(readValues(event.currentTarget));
      }}
      className="auth-form mt-8 grid max-w-md gap-5"
    >
      {children}
    </form>
  );
}
