import { type ComponentProps, useId } from 'react';

// The multi-line and choice siblings of TextField, with the same label, hint and error.

const BOX =
  'w-full min-w-0 rounded-sm border border-field bg-paper px-3 py-2 text-base aria-invalid:border-2 aria-invalid:border-margin';

interface Extra {
  label: string;
  hint?: string;
  error?: string | undefined;
}

function described(id: string, hint?: string, error?: string) {
  return [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
}

function Below({ id, hint, error }: { id: string } & Omit<Extra, 'label'>) {
  return (
    <>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-quiet">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-margin">
          {error}
        </p>
      ) : null}
    </>
  );
}

export function TextArea({
  label,
  hint,
  error,
  className = '',
  ...rest
}: Omit<ComponentProps<'textarea'>, 'id'> & Extra) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      <textarea
        id={id}
        rows={4}
        aria-invalid={error ? true : undefined}
        aria-describedby={described(id, hint, error)}
        className={BOX}
        {...rest}
      />
      <Below id={id} {...(hint ? { hint } : {})} error={error} />
    </div>
  );
}

export function SelectField({
  label,
  hint,
  error,
  className = '',
  children,
  ...rest
}: Omit<ComponentProps<'select'>, 'id'> & Extra) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={described(id, hint, error)}
        className={`min-h-11 ${BOX}`}
        {...rest}
      >
        {children}
      </select>
      <Below id={id} {...(hint ? { hint } : {})} error={error} />
    </div>
  );
}
