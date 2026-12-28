import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { plural } from '@/shared/lib/plural';

import type { Duel, Member, Theme } from './api';
import { deadlineOf, PHASES, THEME_PHASES, themeNews } from './labels';

/** The people of one side, their captain first. */
export function sideOf(duel: Duel, side: Member['side']): Member[] {
  return duel.members
    .filter((member) => member.side === side)
    .sort((one, two) => Number(two.captain) - Number(one.captain));
}

function Side({ team, winner, link }: { team: Member[]; winner: boolean; link: boolean }) {
  return (
    <span className="duel-side" data-winner={winner || undefined}>
      <span className="duel-faces">
        {team.map(({ author }) => (
          <Avatar key={author.slug} name={author.alias} size="lg" appearance={author.appearance} />
        ))}
      </span>
      {team.map(({ author }) =>
        link ? (
          <Link key={author.slug} to={`/authors/${author.slug}`} className="duel-name">
            {author.alias}
            <UserBadge appearance={author.appearance} size={18} />
          </Link>
        ) : (
          <span key={author.slug} className="duel-name">
            {author.alias}
            <UserBadge appearance={author.appearance} size={18} />
          </span>
        ),
      )}
      {winner ? (
        <span className="duel-laurel">{team.length > 1 ? 'переможці' : 'переможець'}</span>
      ) : null}
    </span>
  );
}

/** The two sides facing each other, with what stands between them. */
export function Versus({ duel, link = false }: { duel: Duel; link?: boolean }) {
  const won = duel.phase === 'finished' && duel.outcome === 'win' ? duel.winner : null;
  return (
    <span className="duel-versus" data-teams={duel.team_size > 1 || undefined}>
      <Side team={sideOf(duel, 'challenger')} winner={won === duel.challenger.slug} link={link} />
      <span className="duel-against">проти</span>
      <Side team={sideOf(duel, 'opponent')} winner={won === duel.opponent.slug} link={link} />
    </span>
  );
}

/** How the voting stands: each side's count at its own end of the bar, and who is ahead. */
export function Score({ duel }: { duel: Duel }) {
  const { votes, challenger, opponent } = duel;
  if (!votes || duel.outcome === 'no_contest') return null;
  const one = votes[challenger.slug] ?? 0;
  const two = votes[opponent.slug] ?? 0;
  const total = one + two;
  const ahead = one > two ? challenger : two > one ? opponent : null;
  const said = `${String(total)} ${plural(total, 'голос', 'голоси', 'голосів')}`;
  const lead = !total
    ? 'Голосів ще немає'
    : duel.phase === 'finished'
      ? said
      : `${ahead ? `Веде ${ahead.alias}` : 'Порівну'} · ${said}`;
  return (
    <span className="duel-score">
      <span className="duel-score-bar">
        <b aria-label={`${challenger.alias}: ${String(one)}`}>{one}</b>
        <span aria-hidden="true" data-empty={!total || undefined}>
          <span style={{ flexGrow: one }} />
          <span style={{ flexGrow: two }} />
        </span>
        <b aria-label={`${opponent.alias}: ${String(two)}`}>{two}</b>
      </span>
      <small>{lead}</small>
    </span>
  );
}

export function DuelCard({ duel }: { duel: Duel }) {
  const deadline = deadlineOf(duel);
  const size = String(duel.team_size);
  const call = duel.phase === 'voting' && !duel.my_vote && !duel.my_role;
  return (
    <Link to={`/duels/${duel.id}`} className="duel-card" data-phase={duel.phase}>
      <span className="duel-phase">
        {PHASES[duel.phase]}
        {duel.team_size > 1 ? ` · ${size} на ${size}` : ''}
        {duel.stake ? ` · ставка ${String(duel.stake)} ✦` : ''}
      </span>
      <strong className="duel-card-theme">{duel.theme}</strong>
      <Versus duel={duel} />
      <Score duel={duel} />
      {deadline ? <span className="duel-card-foot">{deadline}</span> : null}
      {duel.my_vote ? <span className="duel-voted">✓ Ти проголосував</span> : null}
      {duel.my_role && !duel.can_answer ? <span className="duel-own">❦ Ти учасник</span> : null}
      <span className="duel-card-go" data-call={call || duel.can_answer || undefined}>
        {duel.can_answer ? 'Відповісти на виклик' : call ? 'Читати й голосувати' : 'Відкрити'}{' '}
        <span aria-hidden="true">→</span>
      </span>
    </Link>
  );
}

const FACES = 5;

export function ThemeCard({ theme }: { theme: Theme }) {
  const news = themeNews(theme);
  const more = theme.authors.length - FACES;
  return (
    <Link to={`/duels/themes/${theme.id}`} className="duel-card" data-phase={theme.phase}>
      <span className="duel-phase">{THEME_PHASES[theme.phase]}</span>
      <strong className="duel-card-theme">{theme.title}</strong>
      {theme.description ? <span className="duel-card-about">{theme.description}</span> : null}
      {theme.authors.length ? (
        <span className="duel-faces">
          {theme.authors.slice(0, FACES).map((one) => (
            <Avatar key={one.slug} name={one.alias} appearance={one.appearance} />
          ))}
          {more > 0 ? <span className="duel-more">+{more}</span> : null}
        </span>
      ) : null}
      <span className="duel-card-about">
        {theme.joined
          ? 'Твій текст уже тут'
          : theme.phase === 'writing'
            ? theme.authors.length
              ? 'Долучайся: місця вистачить усім'
              : 'Почни першим'
            : theme.phase === 'voting' && theme.can_vote && theme.authors.length
              ? 'Прочитай і проголосуй'
              : `Текстів: ${String(theme.authors.length)}`}
      </span>
      {news ? <span className="duel-card-foot">{news}</span> : null}
    </Link>
  );
}
