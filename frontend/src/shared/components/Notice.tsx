import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

type Tone = 'info' | 'success' | 'warning' | 'error';

const TONES = {
  info: { Icon: Info, colour: 'text-ink' },
  success: { Icon: CircleCheck, colour: 'text-success' },
  warning: { Icon: TriangleAlert, colour: 'text-warning' },
  error: { Icon: CircleAlert, colour: 'text-margin' },
};

interface NoticeProps {
  tone?: Tone;
  title: string;
  children?: ReactNode;
  className?: string;
}

/** A message about something that happened. Errors interrupt a screen reader, the rest wait their turn. */
export function Notice({ tone = 'info', title, children, className = '' }: NoticeProps) {
  const { Icon, colour } = TONES[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex max-w-prose gap-3 rounded-sm bg-raised px-4 py-3 ${className}`}
    >
      <Icon
        aria-hidden="true"
        className={`mt-0.5 size-5 shrink-0 ${colour} ${tone === 'success' ? 'is-done-mark' : ''}`}
      />
      <div>
        <p className="font-medium">{title}</p>
        {children ? <div className="mt-1 text-quiet">{children}</div> : null}
      </div>
    </div>
  );
}
