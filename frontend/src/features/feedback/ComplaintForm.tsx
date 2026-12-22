import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { SelectField, TextArea } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { useSendComplaint } from './api';
import { type ComplaintReason, REASONS } from './labels';

export type ComplaintTarget = components['schemas']['ComplaintTarget'];

/**
 * One form for every complaint: about a post, a work, a profile, or (with `general`) anything else.
 * The server refuses repeats and too many at once, and its words are shown as they are.
 */
export function ComplaintForm({
  targetType,
  target = '',
  again,
}: {
  targetType: ComplaintTarget;
  target?: string;
  /** Shown after sending: how to leave or start over. */
  again?: (reset: () => void) => ReactNode;
}) {
  const general = targetType === 'general';
  const send = useSendComplaint();
  const [reason, setReason] = useState<ComplaintReason | ''>('');
  const [details, setDetails] = useState('');
  const [address, setAddress] = useState('');
  const needed = general || reason === 'other';

  if (send.isSuccess)
    return (
      <div className="grid justify-items-start gap-3">
        <Notice tone="success" title="Скаргу надіслано">
          Модератори розглянуть її, а відповідь прийде в сповіщення. Стан видно на сторінці{' '}
          <Link className="underline" to="/complaint">
            «Поскаржитись»
          </Link>
          .
        </Notice>
        {again?.(() => {
          setReason('');
          setDetails('');
          setAddress('');
          send.reset();
        })}
      </div>
    );

  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!reason) return;
        send.mutate({ target_type: targetType, target, reason, details, address });
      }}
    >
      <SelectField
        label="Причина"
        required
        value={reason}
        onChange={(event) => {
          setReason(event.target.value as ComplaintReason | '');
        }}
      >
        <option value="" disabled>
          Обери причину
        </option>
        {Object.entries(REASONS).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      {general ? (
        <TextField
          label="Де це сталося"
          hint="Необов'язково: посилання на сторінку або як її знайти."
          maxLength={200}
          value={address}
          onChange={(event) => {
            setAddress(event.target.value);
          }}
        />
      ) : null}
      <TextArea
        label={needed ? 'Що сталося' : 'Пояснення'}
        hint={
          needed
            ? 'Щонайменше 10 знаків.'
            : "Необов'язково, але допоможе розібратися швидше. Тебе бачать лише модератори."
        }
        rows={4}
        required={needed}
        minLength={needed ? 10 : undefined}
        maxLength={2000}
        value={details}
        onChange={(event) => {
          setDetails(event.target.value);
        }}
      />
      {send.error ? <Notice tone="error" title={send.error.message} /> : null}
      <Button type="submit" busy={send.isPending} className="justify-self-start">
        Надіслати скаргу
      </Button>
    </form>
  );
}
