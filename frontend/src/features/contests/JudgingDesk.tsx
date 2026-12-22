import './jury.css';

import { useState } from 'react';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { TextArea } from '@/shared/components/Field';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

import { useJudgingQueue, useScore } from './api';
import { PoemReader } from './PoemReader';
import { isLong } from './reading';
import type { AssignedEntry, Contest } from './types';
import { Verse } from './Verse';

/** A judge's own poems to read, one mark per criterion. Nobody else's marks are shown. */
export function JudgingDesk({ contest }: { contest: Contest }) {
  const queue = useJudgingQueue(contest.slug);
  const [reading, setReading] = useState<string | null>(null);
  if (queue.isPending) return <Skeleton count={3} />;
  if (queue.isError)
    return (
      <ErrorState
        compact
        title="Роботи не завантажились"
        text={queue.error.message}
        onRetry={() => void queue.refetch()}
      />
    );
  const done = queue.data.filter((item) => item.score).length;
  return (
    <section aria-labelledby="desk" className="grid min-w-0 gap-3">
      <h2 id="desk" className="contest-heading">
        Твоє суддівство
      </h2>
      <p className="text-quiet" role="status">
        {queue.data.length
          ? `Оцінено ${String(done)} з ${String(queue.data.length)}. Оцінку можна змінити до кінця суддівства.`
          : 'Робіт для тебе поки немає.'}
      </p>
      <ul className="grid min-w-0 gap-4">
        {queue.data.map((item) => (
          <JudgedEntry
            key={item.entry.id}
            contest={contest}
            item={item}
            open={contest.phase === 'voting'}
            onRead={() => {
              setReading(item.entry.id);
            }}
          />
        ))}
      </ul>
      {reading ? (
        <PoemReader
          poems={queue.data.map(({ entry }) => ({
            id: entry.id,
            title: entry.title,
            body: entry.body,
            author: entry.author?.alias ?? 'Автор прихований',
          }))}
          at={reading}
          onAt={setReading}
        />
      ) : null}
    </section>
  );
}

function JudgedEntry({
  contest,
  item,
  open,
  onRead,
}: {
  contest: Contest;
  item: AssignedEntry;
  open: boolean;
  onRead: () => void;
}) {
  const { entry, score } = item;
  const save = useScore(contest.slug, entry.id);
  const [marks, setMarks] = useState<string[]>(() =>
    contest.criteria.map((_, at) => String(score?.marks[at] ?? '')),
  );
  const [comment, setComment] = useState(score?.comment ?? '');
  const complete = contest.criteria.every((c, at) => {
    const value = marks[at] ?? '';
    return (
      value !== '' &&
      Number.isInteger(Number(value)) &&
      Number(value) >= 0 &&
      Number(value) <= c.max
    );
  });
  return (
    <li
      id={`poem-${entry.id}`}
      tabIndex={-1}
      className="poem"
      data-chosen={(score && !score.recused) || undefined}
    >
      <Verse
        heading="h3"
        title={entry.title}
        body={entry.body}
        folded={isLong(entry.body)}
        author={
          entry.author ? (
            <>
              {entry.author.alias}
              <UserBadge appearance={entry.author.appearance} />
            </>
          ) : (
            'Автор прихований'
          )
        }
      />
      {isLong(entry.body) ? (
        <button type="button" className="poem-unfold" onClick={onRead}>
          Читати повністю
        </button>
      ) : null}
      {score ? (
        <p className="poem-mark">
          {score.recused ? 'Самовідвід' : `Твоя оцінка: ${String(score.total)} зі 100`}
        </p>
      ) : null}
      {open ? (
        <form
          className="jury-marks"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate({ marks: marks.map(Number), comment, recused: false });
          }}
        >
          {contest.criteria.map((criterion, at) => (
            // Two criteria may carry one name.
            <label key={`${String(at)}-${criterion.name}`}>
              <span>
                {criterion.name}{' '}
                <small>
                  (0–{criterion.max}, вага {criterion.weight})
                </small>
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={criterion.max}
                value={marks[at] ?? ''}
                onChange={(event) => {
                  const next = [...marks];
                  next[at] = event.target.value;
                  setMarks(next);
                }}
              />
            </label>
          ))}
          <TextArea
            label="Відгук (необовʼязково)"
            rows={3}
            maxLength={2000}
            className="jury-comment"
            value={comment}
            onChange={(event) => {
              setComment(event.target.value);
            }}
          />
          {save.error ? <Notice tone="error" title={save.error.message} /> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={save.isPending} disabled={!complete}>
              Зберегти оцінку
            </Button>
            <Button
              look="quiet"
              disabled={save.isPending}
              onClick={() => {
                save.mutate({ marks: [], comment, recused: true });
              }}
            >
              Конфлікт інтересів — самовідвід
            </Button>
          </div>
        </form>
      ) : null}
    </li>
  );
}
