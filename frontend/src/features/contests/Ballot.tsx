import './ballot.css';

import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { plural } from '@/shared/lib/plural';

import { PLACES } from './labels';
import type { Contest, Entry } from './types';
import type { BallotDraft } from './useBallot';

type TitleOf = (id: string) => string;

const worth = (contest: Contest) => [
  contest.points_first,
  contest.points_second,
  contest.points_third,
];

/** The places a reader can give to one poem. */
export function PlacePicker({ entry, ballot }: { entry: Entry; ballot: BallotDraft }) {
  return (
    <div role="group" aria-label={`Місце для «${entry.title}»`} className="places">
      {PLACES.slice(0, ballot.needed).map((label, at) => (
        <button
          key={label}
          type="button"
          aria-pressed={ballot.chosen[at] === entry.id}
          onClick={() => {
            ballot.place(entry.id, at);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** The ballot in progress: it stays in sight while the poems are read. */
export function BallotBar({
  contest,
  ballot,
  titleOf,
}: {
  contest: Contest;
  ballot: BallotDraft;
  titleOf: TitleOf;
}) {
  const { chosen, picked, needed } = ballot;
  return (
    <div className="ballot-bar">
      <ol className="ballot-slots">
        {chosen.map((id, at) => (
          <Slot
            key={PLACES[at]}
            at={at}
            points={worth(contest)[at] ?? 0}
            {...(id ? { id, title: titleOf(id) } : {})}
          />
        ))}
      </ol>
      <p role="status" className="ballot-count">
        Обрано {picked} з {needed}
      </p>
      {ballot.confirming ? null : (
        <Button
          disabled={picked < needed}
          onClick={() => {
            ballot.setConfirming(true);
          }}
        >
          Проголосувати
        </Button>
      )}
      {ballot.error ? <Notice tone="error" title={ballot.error.message} /> : null}
      {ballot.confirming ? (
        <div className="ballot-confirm">
          <span className="font-medium">Змінити вже не можна. Подати?</span>
          <Button busy={ballot.busy} onClick={ballot.send}>
            Так, подати
          </Button>
          <Button
            look="quiet"
            onClick={() => {
              ballot.setConfirming(false);
            }}
          >
            Ні
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** The reader's sent ballot. */
export function BallotCast({
  contest,
  cast,
  titleOf,
}: {
  contest: Contest;
  cast: (string | null)[];
  titleOf: TitleOf;
}) {
  return (
    <section aria-label="Твій бюлетень" className="ballot-cast">
      <p className="ballot-cast-title">Твій бюлетень прийнято</p>
      <ol className="ballot-slots">
        {cast.map((id, at) =>
          id ? (
            <Slot key={id} at={at} points={worth(contest)[at] ?? 0} title={titleOf(id)} id={id} />
          ) : null,
        )}
      </ol>
    </section>
  );
}

/** One line of the ballot: a place, what it is worth and the poem that holds it. */
function Slot({
  at,
  points,
  id,
  title,
}: {
  at: number;
  points: number;
  id?: string;
  title?: string;
}) {
  const inside = (
    <>
      <span className="ballot-place">{at + 1}</span>
      <span className="ballot-poem">
        <span>{title ?? 'Обери вірш'}</span>
        <small>
          {points} {plural(points, 'бал', 'бали', 'балів')}
        </small>
      </span>
    </>
  );
  return (
    <li data-filled={id ? true : undefined}>
      {id ? (
        <button
          type="button"
          aria-label={`${PLACES[at] ?? ''}: «${title ?? ''}». Перейти до вірша`}
          onClick={() => {
            const leaf = document.getElementById(`poem-${id}`);
            leaf?.scrollIntoView({ block: 'center' });
            leaf?.focus({ preventScroll: true });
          }}
        >
          {inside}
        </button>
      ) : (
        <div>{inside}</div>
      )}
    </li>
  );
}
