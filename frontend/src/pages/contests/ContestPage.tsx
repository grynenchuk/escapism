import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { useContest, useContestAction } from '@/features/contests/api';
import { ContestGone } from '@/features/contests/ContestGone';
import { Entries, EntryForm } from '@/features/contests/Entries';
import { entriesLabel, formatDate, stateOf, timeLeft } from '@/features/contests/labels';
import { ResultsBoard } from '@/features/contests/Results';
import type { Contest } from '@/features/contests/types';
import { Button, ButtonLink } from '@/shared/components/Button';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';

export function ContestPage() {
  const { slug = '' } = useParams();
  const contest = useContest(slug);
  if (contest.isPending) return <Loader full label="Відкриваємо конкурс…" />;
  if (contest.isError)
    return <ContestGone error={contest.error} onRetry={() => void contest.refetch()} />;
  return <View key={slug} contest={contest.data} />;
}

function View({ contest }: { contest: Contest }) {
  const me = useMe().data;
  const [params] = useSearchParams();
  const [adding, setAdding] = useState(params.get('add') === '1');
  const running = contest.status === 'published';
  const canAdd =
    Boolean(me) &&
    running &&
    contest.phase === 'submissions' &&
    contest.my_entries_count < contest.max_entries_per_author;
  const left = timeLeft(contest);

  const facts: [string, string][] = [
    ['Прийом віршів з', formatDate(contest.submissions_open_at)],
    ['Прийом до', formatDate(contest.submissions_close_at)],
    ['Голосування до', formatDate(contest.voting_close_at)],
    [
      'Бали за 1, 2, 3 місце',
      [contest.points_first, contest.points_second, contest.points_third].join(' · '),
    ],
    ['Віршів від автора', `до ${String(contest.max_entries_per_author)}`],
    ...(contest.max_participants
      ? [['Учасників', `не більше ${String(contest.max_participants)}`] as [string, string]]
      : []),
    ['Подано', entriesLabel(contest.entries_count)],
  ];

  return (
    <article className="mx-auto grid w-full max-w-(--page-wide) min-w-0 gap-6 wrap-anywhere">
      <title>{`${contest.title} — Escapism`}</title>
      <Masthead
        kicker={`Конкурс · ${stateOf(contest)}${left ? ` · ${left}` : ''}`}
        title={contest.title}
        actions={
          canAdd && !adding ? (
            <Button
              onClick={() => {
                setAdding(true);
              }}
            >
              Додати вірш
            </Button>
          ) : null
        }
      />
      {contest.can_manage ? <Manage contest={contest} /> : null}
      {contest.status === 'cancelled' ? <Notice tone="warning" title="Конкурс скасовано" /> : null}
      {running && contest.phase === 'voting' && me && !me.email_verified ? (
        <Notice tone="warning" title="Щоб голосувати, підтвердь пошту">
          <Link to="/account" className="font-medium text-margin underline">
            До налаштувань
          </Link>
        </Notice>
      ) : null}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-6">
          <p className="max-w-prose font-reading text-reading whitespace-pre-line">
            {contest.description || 'Опису поки немає.'}
          </p>
          {canAdd && adding ? (
            <EntryForm
              contest={contest}
              onDone={() => {
                setAdding(false);
              }}
            />
          ) : null}
          {running && contest.phase === 'finished' ? <ResultsBoard slug={contest.slug} /> : null}
          {contest.status === 'draft' || (running && contest.phase === 'upcoming') ? null : (
            <section aria-labelledby="poems" className="grid min-w-0 gap-4">
              <h2 id="poems" className="text-heading">
                Вірші
              </h2>
              <Entries contest={contest} signedIn={Boolean(me)} />
            </section>
          )}
        </div>
        <aside className="grid content-start gap-4 rounded-sm border border-rule p-5">
          <dl className="grid gap-3">
            {facts.map(([term, value]) => (
              <div key={term}>
                <dt className="text-sm text-quiet">{term}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
            <div>
              <dt className="text-sm text-quiet">Куратор</dt>
              <dd>
                <Link
                  to={`/authors/${contest.curator.slug}`}
                  className="font-medium hover:text-margin"
                >
                  {contest.curator.alias}
                </Link>
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </article>
  );
}

const CONFIRM = {
  cancel: { ask: 'Скасувати конкурс? Відновити його не можна.', yes: 'Так, скасувати' },
  delete: { ask: 'Видалити чернетку назавжди?', yes: 'Так, видалити' },
};

function Manage({ contest }: { contest: Contest }) {
  const action = useContestAction(contest.slug);
  const navigate = useNavigate();
  const [asked, setAsked] = useState<keyof typeof CONFIRM | null>(null);
  const draft = contest.status === 'draft';
  if (!draft && !(contest.status === 'published' && contest.phase !== 'finished')) return null;
  return (
    <div className="grid gap-3 rounded-sm bg-raised p-3">
      {action.error ? <Notice tone="error" title={action.error.message} /> : null}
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
