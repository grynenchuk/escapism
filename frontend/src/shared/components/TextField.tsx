import { Eye, EyeOff } from 'lucide-react';
import { type ComponentProps, useId, useState } from 'react';

interface TextFieldProps extends Omit<ComponentProps<'input'>, 'id'> {
  label: string;
  hint?: string;
  error?: string | undefined;
}

export function TextField({ label, hint, error, className = '', type, ...rest }: TextFieldProps) {
  const id = useId();
  const password = type === 'password';
  const [visible, setVisible] = useState(false);
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={password && visible ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
          className={`min-h-11 w-full rounded-sm border border-field bg-paper px-3 py-2 text-base aria-invalid:border-2 aria-invalid:border-margin ${password ? 'pr-12' : ''}`}
          {...rest}
        />
        {password ? (
          <button
            type="button"
            aria-label="Показати пароль"
            aria-pressed={visible}
            onClick={() => {
              setVisible((value) => !value);
            }}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-sm text-quiet hover:text-ink"
          >
            {visible ? (
              <EyeOff aria-hidden="true" className="size-5" />
            ) : (
              <Eye aria-hidden="true" className="size-5" />
            )}
          </button>
        ) : null}
      </div>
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
    </div>
  );
}
