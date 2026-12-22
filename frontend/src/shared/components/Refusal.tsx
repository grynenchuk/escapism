import { X } from 'lucide-react';
import { useState } from 'react';

import { Button } from './Button';
import { TextField } from './TextField';

/**
 * Refusing or removing asks why, in place: the reason reaches the person with their notification.
 */
export function Refusal({
  label = 'Відхилити',
  name,
  busy = false,
  required = false,
  look = 'secondary',
  onConfirm,
}: {
  label?: string;
  /** Who or what it concerns, so each button has a name of its own. */
  name: string;
  busy?: boolean;
  required?: boolean;
  look?: 'secondary' | 'quiet';
  onConfirm: (reason: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open)
    return (
      <Button
        look={look}
        disabled={busy}
        aria-label={`${label}: ${name}`}
        onClick={() => {
          setOpen(true);
        }}
      >
        <X aria-hidden="true" size={16} /> {label}
      </Button>
    );
  return (
    <form
      aria-label={`${label}: ${name}`}
      className="flex w-full min-w-0 flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm(reason.trim());
      }}
    >
      <TextField
        label={required ? 'Причина' : 'Причина (необовʼязково)'}
        hint="Людина побачить її у сповіщенні."
        className="min-w-0 flex-1 basis-60"
        maxLength={500}
        required={required}
        minLength={required ? 3 : undefined}
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
      <Button type="submit" busy={busy}>
        {label}
      </Button>
      <Button
        look="quiet"
        onClick={() => {
          setOpen(false);
        }}
      >
        Назад
      </Button>
    </form>
  );
}
