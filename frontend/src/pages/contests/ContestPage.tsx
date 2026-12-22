import '@/features/contests/contest-page.css';

import { ArrowLeft } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { UserBadge } from '@/features/economy/Cosmetics';
import { useContest } from '@/features/contests/api';
import { ContestGone } from '@/features/contests/ContestGone';
import { ContestManage } from '@/features/contests/ContestManage';
import { Entries } from '@/features/contests/Entries';
import { EntryForm } from '@/features/contests/EntryForm';
import { hasBallots, hasJury, MIXED_SHARES } from '@/features/contests/judging';
import { JudgeInvitation, JuryPanel, ScoreSheet } from '@/features/contests/Jury';
import { JudgingDesk } from '@/features/contests/JudgingDesk';
import {
  entriesLabel,
  formatDate,
  SCOPE_LABELS,
  stateOf,
  timeLeft,
} from '@/features/contests/labels';
import { PublishOutcome } from '@/features/contests/PublishOutcome';
import { ResultsBoard } from '@/features/contests/Results';
import { FollowButton } from '@/features/follows/FollowButton';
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
  // A failed refetch keeps what is already read on screen.
  if (!contest.data)
    return <ContestGone error={contest.error} onRetry={() => void contest.refetch()} />;
  return <View key={slug} contest={contest.data} />;
}

function View({ contest }: { contest: Contest }) {
  const me = useMe().data;
  const [params] = useSearchParams();
  const [adding, setAdding] = useState(params.get('add') === '1');
  const running = contest.status === 'published';
  const canAdd = !contest.enter_block;
  const jury = hasJury(contest.judging);
  // Anonymous judging keeps the poems shut until the results are announced.
  // In mixed judging readers vote, so the poems are open and only the names are hidden.
  const hidden =
    contest.judging === 'jury' &&
    contest.anonymous &&
    !contest.results_announced &&
    !contest.can_manage;
  // A contest cancelled before its poems were opened keeps them closed.
  const readable =
    !hidden &&
    contest.status !== 'draft' &&
    contest.phase !== 'upcoming' &&
    (running || contest.phase !== 'submissions');
  const left = timeLeft(contest);
  const points = [contest.points_first, contest.points_second, contest.points_third].join(' · ');

  return (
    <article className="contest-page mx-auto grid w-full max-w-(--page-wide) min-w-0 wrap-anywhere">
      <title>{`${contest.title} — Escapism`}</title>
      <div className="contest-side">
        <Link to="/contests" className="contest-back">
          <ArrowLeft aria-hidden="true" size={18} /> Назад до конкурсів
        </Link>
        {contest.can_manage ? <ContestManage contest={contest} /> : null}
        {contest.judge_status === 'invited' ? <JudgeInvitation contest={contest} /> : null}
        {contest.status === 'cancelled' ? (
          <Notice tone="warning" title="Конкурс скасовано" />
        ) : null}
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
          <p className="contest-where">
            {contest.community ? (
              <>
                Конкурс спільноти{' '}
                <Link to={`/communities/${contest.community.slug}`}>{contest.community.name}</Link>
              </>
            ) : (
              SCOPE_LABELS[contest.scope]
            )}
            {contest.category ? ` · ${contest.category.label}` : null}
          </p>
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
          {running && contest.phase === 'submissions' ? <WhyNot contest={contest} /> : null}
          {contest.status === 'cancelled' ? null : <Stages contest={contest} />}
        </div>
        <dl className="contest-facts">
          <Fact term="Подано">{entriesLabel(contest.entries_count)}</Fact>
          {jury ? (
            <Fact term="Оцінює">
              {contest.judging === 'mixed' ? MIXED_SHARES : 'журі'}
              {contest.anonymous ? ', анонімно' : ''}
            </Fact>
          ) : null}
          {hasBallots(contest.judging) ? <Fact term="Бали за місця">{points}</Fact> : null}
          <Fact term="Від автора">до {contest.max_entries_per_author}</Fact>
          {contest.max_participants ? (
            <Fact term="Місць">
              {contest.participants_count} з {contest.max_participants} зайнято
            </Fact>
          ) : null}
          {contest.held_at ? <Fact term="Проведення">{formatDate(contest.held_at)}</Fact> : null}
          {contest.results_visibility === 'participants' ? (
            <Fact term="Результати">лише для учасників</Fact>
          ) : null}
          <Fact term="Організатор">
            {contest.curator ? (
              <>
                <Link to={`/authors/${contest.curator.slug}`}>{contest.curator.alias}</Link>
                <UserBadge appearance={contest.curator.appearance} />
              </>
            ) : (
              'обліковий запис видалено'
            )}
          </Fact>
        </dl>

        <Terms contest={contest} />
      </div>

      <div className="contest-main">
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
            {contest.can_manage ? <PublishOutcome slug={contest.slug} /> : null}
            <ResultsBoard slug={contest.slug} judging={contest.judging} />
            {jury && me ? <ScoreSheet contest={contest} /> : null}
            <ContestHonours slug={contest.slug} canManage={contest.can_manage} />
          </>
        ) : null}
        {jury && contest.judge_status === 'accepted' && running ? (
          contest.phase === 'voting' || contest.phase === 'finished' ? (
            <JudgingDesk contest={contest} />
          ) : (
            <Notice title="Ти в журі">Роботи відкриються тобі після кінця прийому.</Notice>
          )
        ) : null}
        {jury ? <JuryPanel contest={contest} /> : null}
        {readable ? (
          <section aria-labelledby="poems" className="grid min-w-0 gap-3">
            <h2 id="poems" className="contest-heading">
              Вірші
            </h2>
            <Entries contest={contest} signedIn={Boolean(me)} />
          </section>
        ) : null}
      </div>
    </article>
  );
}

/** Says why the viewer cannot send a poem, and what would change that. */
function WhyNot({ contest }: { contest: Contest }) {
  const block = contest.enter_block;
  if (!block || block === 'closed' || block === 'organizer') return null;
  return (
    <div className="contest-why" role="status">
      {block === 'sign_in' ? (
        <Link to="/sign-in">Увійди, щоб взяти участь</Link>
      ) : block === 'not_following' && contest.curator ? (
        <>
          <span>Участь лише для підписників організатора.</span>
          <FollowButton slug={contest.curator.slug} following={false} />
        </>
      ) : block === 'not_member' && contest.community ? (
        <>
          <span>Участь лише для учасників спільноти.</span>
          <Link to={`/communities/${contest.community.slug}`}>До спільноти</Link>
        </>
      ) : block === 'full' ? (
        <span>Усі місця вже зайняті.</span>
      ) : block === 'limit_reached' ? (
        <span>Твою участь прийнято.</span>
      ) : block === 'judge' ? (
        <span>Ти в журі, тому не подаєш робіт.</span>
      ) : null}
    </div>
  );
}

function Terms({ contest }: { contest: Contest }) {
  const sections = [
    ['Правила участі', contest.rules],
    ['Вимоги до робіт', contest.requirements],
    ['Номінації', contest.nominations.join('\n')],
    [
      'Критерії оцінювання',
      hasJury(contest.judging)
        ? contest.criteria
            .map((c) => `${c.name} — до ${String(c.max)} балів, вага ${String(c.weight)}`)
            .join('\n')
        : '',
    ],
  ].filter(([, text]) => text);
  if (!sections.length) return null;
  return (
    <div className="contest-terms">
      {sections.map(([title, text]) => (
        <details key={title}>
          <summary>{title}</summary>
          <p>{text}</p>
        </details>
      ))}
    </div>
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
