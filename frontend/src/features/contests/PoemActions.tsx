import { useState } from 'react';

import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { useRemoveEntry } from './api';
import type { Contest, Entry } from './types';

/** Changing or taking back one's own poem, or removing another's with a reason when running the contest. */
export function PoemActions({
  contest,
  entry,
  onEdit,
}: {
  contest: Contest;
  entry: Entry;
  onEdit: () => void;
}) {
  const [mode, setMode] = useState<'withdraw' | 'remove' | null>(null);
  const [reason, setReason] = useState('');
  const remove = useRemoveEntry(contest.slug);
  const changeable = entry.status === 'active' && contest.status === 'published';
  const canChange = changeable && entry.mine && contest.phase === 'submissions';
  const canRemove = changeable && !entry.mine && contest.can_manage && contest.phase !== 'finished';
  const close = () => {
    setMode(null);
  };
  if (!canChange && !canRemove) return null;

  return (
    <div className="poem-actions">
      {remove.error ? <Notice tone="error" title={remove.error.message} /> : null}
      {mode === 'withdraw' ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Забрати вірш із конкурсу?</span>
          <Button
            busy={remove.isPending}
            onClick={() => {
              remove.mutate({ id: entry.id });
            }}
          >
            Так, забрати
          </Button>
          <Button look="quiet" onClick={close}>
            Ні
          </Button>
        </div>
      ) : mode === 'remove' ? (
        <div className="grid gap-2">
          <TextField
            label="Причина"
            maxLength={500}
            value={reason}
            onChange={(change) => {
              setReason(change.target.value);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!reason.trim()}
              busy={remove.isPending}
              onClick={() => {
                remove.mutate({ id: entry.id, reason: reason.trim() }, { onSuccess: close });
              }}
            >
              Прибрати
            </Button>
            <Button look="quiet" onClick={close}>
              Скасувати
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {canChange ? (
            <>
              <Button
                look="secondary"
                onClick={() => {
                  onEdit();
                }}
              >
                Змінити
              </Button>
              <Button
                look="quiet"
                onClick={() => {
                  setMode('withdraw');
                }}
              >
                Забрати
              </Button>
            </>
          ) : (
            <Button
              look="quiet"
              aria-label={`Прибрати «${entry.title}»`}
              onClick={() => {
                setMode('remove');
              }}
            >
              Прибрати заявку
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
