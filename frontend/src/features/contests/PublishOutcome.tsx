import './outcome.css';

import { Megaphone } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { SystemPanel } from '@/features/shell/SystemPanel';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';

import { useAnnouncement, usePublishOutcome } from './api';
import { type Outcome, OutcomeCard } from './OutcomeCard';

/** For those who run a finished contest: tell one of their communities how it ended. */
export function PublishOutcome({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        look="secondary"
        className="justify-self-start"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Megaphone aria-hidden="true" size={18} />
        Опублікувати підсумки
      </Button>
      {open ? (
        <SystemPanel
          open
          title="Підсумки у спільноту"
          onClose={() => {
            setOpen(false);
          }}
        >
          <Preview slug={slug} />
        </SystemPanel>
      ) : null}
    </>
  );
}

const MEDALS = ['🥇', '🥈', '🥉'];

/** A ready announcement: who won, with links to them and to the works, and a word to the readers. */
export function suggestion(outcome: Outcome): string {
  if (!outcome.winners.length) return '';
  const lines = outcome.winners.map((winner) => {
    const mark = winner.place ? (MEDALS[winner.place - 1] ?? '🏅') : '✨';
    const who = winner.author ? ` [${winner.author.alias}](@${winner.author.slug})` : '';
    return `${mark} **${winner.award}:**${who}, «${winner.work}»`;
  });
  return [
    '**Вітаємо переможців!** 🎉',
    '',
    ...lines,
    '',
    `[Читати всі роботи](/contests/${outcome.slug})`,
    '',
    '__Підтримайте авторів своїми коментарями: кожен відгук важливий.__',
  ].join('\n');
}

function Preview({ slug }: { slug: string }) {
  const announcement = useAnnouncement(slug);
  const publish = usePublishOutcome(slug);
  const [chosen, setChosen] = useState('');
  // Null until the organiser types: the suggested greeting names the winners.
  const [typed, setTyped] = useState<string | null>(null);
  if (announcement.isPending) return <Skeleton count={3} />;
  if (announcement.isError)
    return (
      <ErrorState
        compact
        title="Поки не можна опублікувати"
        text={announcement.error.message}
        onRetry={() => void announcement.refetch()}
      />
    );
  const { communities, summary } = announcement.data;
  const free = communities.filter((place) => !place.post_id);
  const words = typed ?? suggestion(summary);
  const community = free.some((place) => place.slug === chosen) ? chosen : (free[0]?.slug ?? '');
  const told = communities.filter((place) => place.post_id);
  return (
    <form
      className="outcome-form"
      onSubmit={(event) => {
        event.preventDefault();
        publish.mutate({ community, words });
      }}
    >
      {told.length ? (
        <p role="status">
          Уже опубліковано:{' '}
          {told.map((place, at) => (
            <span key={place.slug}>
              {at ? ', ' : ''}
              <Link className="underline" to={`/posts/${String(place.post_id)}`}>
                {place.name}
              </Link>
            </span>
          ))}
        </p>
      ) : null}
      {free.length ? (
        <>
          <label>
            Спільнота
            <select
              value={community}
              onChange={(event) => {
                setChosen(event.target.value);
                publish.reset();
              }}
            >
              {free.map((place) => (
                <option key={place.slug} value={place.slug}>
                  {place.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Твої слова (необовʼязково)
            <textarea
              rows={9}
              maxLength={2000}
              value={words}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
            />
          </label>
        </>
      ) : (
        <p>
          {communities.length
            ? 'Підсумки вже є в усіх твоїх спільнотах.'
            : 'Немає спільноти, куди це можна опублікувати: вступи в спільноту або створи свою.'}
        </p>
      )}
      <p className="text-quiet">Так побачать допис:</p>
      <OutcomeCard outcome={summary} />
      {publish.isError ? (
        <p role="alert" className="text-margin">
          {publish.error.message}
        </p>
      ) : null}
      {free.length ? (
        <Button type="submit" busy={publish.isPending}>
          Опублікувати
        </Button>
      ) : null}
    </form>
  );
}
