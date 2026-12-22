import { LoaderCircle } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Link, type LinkProps } from 'react-router';

type Look = 'primary' | 'secondary' | 'quiet';

const BASE =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-sm px-5 py-2 font-medium transition-colors ' +
  'disabled:cursor-not-allowed disabled:opacity-60';

const LOOKS: Record<Look, string> = {
  primary: 'bg-margin text-on-margin hover:bg-[color-mix(in_srgb,var(--margin)_86%,var(--ink))]',
  secondary: 'border-field hover:border-ink hover:bg-raised border',
  quiet: 'hover:bg-raised',
};

interface ButtonProps extends ComponentProps<'button'> {
  look?: Look;
  /** Shows progress and prevents a second press. The label stays, so the button keeps its name. */
  busy?: boolean;
}

export function Button({
  look = 'primary',
  busy = false,
  disabled = false,
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      data-look={look}
      className={`${BASE} ${LOOKS[look]} ${className}`}
      {...rest}
    >
      {busy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({
  look = 'primary',
  className = '',
  ...rest
}: LinkProps & { look?: Look; className?: string }) {
  // The app frame's `.feed a { color: inherit }` would otherwise win over the colour of a filled button.
  const colour = look === 'primary' ? 'text-on-margin!' : '';
  return (
    <Link data-look={look} className={`${BASE} ${LOOKS[look]} ${colour} ${className}`} {...rest} />
  );
}
