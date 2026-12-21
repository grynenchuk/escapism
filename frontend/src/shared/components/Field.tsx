import { type ComponentProps, type ReactNode, useId } from 'react';

// The multi-line and choice siblings of TextField, with the same label, hint and error.

const BOX =
  'w-full min-w-0 rounded-sm border border-field bg-paper px-3 py-2 text-base aria-invalid:border-2 aria-invalid:border-margin';

/** One step of a long form: what it is about on the left, its fields beside it on wide screens. */
export function FormSection({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="form-section grid min-w-0 gap-4 border-t border-rule pt-6 lg:grid-cols-[minmax(0,16rem)_minmax(0,44rem)] lg:gap-10"
    >
      <div className="grid content-start gap-1">
        <h2 id={id} className="font-display text-xl font-medium">
          {title}
        </h2>
        {text ? <p className="text-sm text-quiet">{text}</p> : null}
      </div>
      <div className="grid min-w-0 gap-4">{children}</div>
    </section>
  );
}

/** The buttons of a sectioned form, on the line of its fields. */
export function FormFoot({ children }: { children: ReactNode }) {
  return (
    <div className="form-foot grid gap-4 border-t border-rule pt-6 lg:grid-cols-[minmax(0,16rem)_minmax(0,44rem)] lg:gap-10">
      <div className="grid min-w-0 justify-items-start gap-4 lg:col-start-2">{children}</div>
    </div>
  );
}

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
