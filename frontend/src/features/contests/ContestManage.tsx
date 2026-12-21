import './contest-page.css';

import { useState } from 'react';
import { useNavigate } from 'react-router';

import { Button, ButtonLink } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

import { useContestAction } from './api';
import type { Contest } from './types';

const CONFIRM = {
  cancel: { ask: 'Скасувати конкурс? Відновити його не можна.', yes: 'Так, скасувати' },
  delete: { ask: 'Видалити чернетку назавжди?', yes: 'Так, видалити' },
};

/** What the curator can do with the whole contest. */
export function ContestManage({ contest }: { contest: Contest }) {
  const action = useContestAction(contest.slug);
  const navigate = useNavigate();
  const [asked, setAsked] = useState<keyof typeof CONFIRM | null>(null);
  const [publishHint, setPublishHint] = useState<string | null>(null);
  const draft = contest.status === 'draft';
  if (!draft && !(contest.status === 'published' && contest.phase !== 'finished')) return null;
  return (
    <div className="contest-manage grid gap-3">
      {action.error ? <Notice tone="error" title={action.error.message} /> : null}
      {publishHint ? <Notice tone="error" title={publishHint} /> : null}
      {asked ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{CONFIRM[asked].ask}</span>
          <Button
            busy={action.isPending}
            onClick={() => {
              action.mutate(asked, {
                onSuccess: () => {
                  if (asked === 'delete') void navigate('/contests');
                  setAsked(null);
                },
              });
            }}
          >
            {CONFIRM[asked].yes}
          </Button>
          <Button
            look="quiet"
            onClick={() => {
              setAsked(null);
            }}
          >
            Ні
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {draft ? (
            <Button
              busy={action.isPending}
              onClick={() => {
                const missing = [
                  !contest.description.trim() ? 'опис' : null,
                  !contest.submissions_open_at ? 'початок прийому' : null,
                  !contest.submissions_close_at ? 'кінець прийому' : null,
                  !contest.voting_close_at ? 'кінець голосування' : null,
                ].filter((value): value is string => value !== null);
                if (missing.length) {
                  setPublishHint(`Для публікації заповни: ${missing.join(', ')}.`);
                  return;
                }
                setPublishHint(null);
                action.mutate('publish');
              }}
            >
              Опублікувати
            </Button>
          ) : null}
          <ButtonLink to={`/contests/${contest.slug}/edit`} look="secondary">
            Редагувати
          </ButtonLink>
          <Button
            look="quiet"
            onClick={() => {
              action.reset();
              setAsked(draft ? 'delete' : 'cancel');
            }}
          >
            {draft ? 'Видалити' : 'Скасувати конкурс'}
          </Button>
        </div>
      )}
    </div>
  );
}
