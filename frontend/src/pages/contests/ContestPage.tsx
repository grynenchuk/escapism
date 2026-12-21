import '@/features/contests/contest-page.css';

import { ArrowLeft } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { useContest } from '@/features/contests/api';
import { ContestGone } from '@/features/contests/ContestGone';
import { ContestManage } from '@/features/contests/ContestManage';
import { Entries } from '@/features/contests/Entries';
import { EntryForm } from '@/features/contests/EntryForm';
import { entriesLabel, stateOf, timeLeft } from '@/features/contests/labels';
import { ResultsBoard } from '@/features/contests/Results';
import { ContestHonours } from '@/features/honours/ContestHonours';
import { Stages } from '@/features/contests/Stages';
import type { Contest } from '@/features/contests/types';
import { Button } from '@/shared/components/Button';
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
  // A contest cancelled before its poems were opened keeps them closed.
  const readable =
    contest.status !== 'draft' &&
    contest.phase !== 'upcoming' &&
    (running || contest.phase !== 'submissions');
  const left = timeLeft(contest);
  const points = [contest.points_first, contest.points_second, contest.points_third].join(' · ');

  return (
    <article className="contest-page mx-auto grid w-full max-w-(--page-wide) min-w-0 wrap-anywhere">
      <title>{`${contest.title} — Escapism`}</title>
      <Link to="/contests" className="contest-back">
        <ArrowLeft aria-hidden="true" size={18} /> Назад до конкурсів
      </Link>
      {contest.can_manage ? <ContestManage contest={contest} /> : null}
      {contest.status === 'cancelled' ? <Notice tone="warning" title="Конкурс скасовано" /> : null}
      {running && contest.phase === 'voting' && me && !me.email_verified ? (
        <Notice tone="warning" title="Щоб голосувати, підтвердь пошту">
          <Link to="/account" className="font-medium text-margin underline">
            До налаштувань
          </Link>
        </Notice>
      ) : null}

      <div className="contest-hero" data-phase={running ? contest.phase : 'off'}>
        <Masthead
          kicker={`Конкурс · ${stateOf(contest)}${left ? ` · ${left}` : ''}`}
          title={contest.title}
        />
        <Description text={contest.description || 'Опису поки немає.'} />
        {canAdd && !adding ? (
          <Button
            className="justify-self-center"
            onClick={() => {
              setAdding(true);
            }}
          >
            Додати вірш
          </Button>
        ) : null}
        {contest.status === 'cancelled' ? null : <Stages contest={contest} />}
      </div>
      <dl className="contest-facts">
        <Fact term="Подано">{entriesLabel(contest.entries_count)}</Fact>
        <Fact term="Бали за місця">{points}</Fact>
        <Fact term="Від автора">до {contest.max_entries_per_author}</Fact>
        {contest.max_participants ? (
          <Fact term="Учасників">не більше {contest.max_participants}</Fact>
        ) : null}
        <Fact term="Куратор">
          <Link to={`/authors/${contest.curator.slug}`}>{contest.curator.alias}</Link>
        </Fact>
      </dl>

      {canAdd && adding ? (
        <EntryForm
          contest={contest}
          onDone={() => {
            setAdding(false);
          }}
        />
      ) : null}
      {running && contest.phase === 'finished' ? (
        <>
          <ResultsBoard slug={contest.slug} />
          <ContestHonours slug={contest.slug} canManage={contest.can_manage} />
        </>
      ) : null}
      {readable ? (
        <section aria-labelledby="poems" className="grid min-w-0 gap-3">
          <h2 id="poems" className="contest-heading">
            Вірші
          </h2>
          <Entries contest={contest} signedIn={Boolean(me)} />
        </section>
      ) : null}
    </article>
  );
}

/** The curator's terms. Long ones are folded, so the stages and the poems stay near the top. */
function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 400 || text.split('\n').length > 6;
  return (
    <div className="grid min-w-0 justify-items-center">
      <p className={`contest-epigraph ${long && !open ? 'line-clamp-4' : ''}`}>{text}</p>
      {long ? (
        <button
          type="button"
          aria-expanded={open}
          className="contest-more"
          onClick={() => {
            setOpen(!open);
          }}
        >
          {open ? 'Згорнути опис' : 'Читати весь опис'}
        </button>
      ) : null}
    </div>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}
