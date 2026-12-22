import './poems.css';

import { useState } from 'react';
import { Link } from 'react-router';

import { ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

import { useEntries } from './api';
import { BallotBar, BallotCast, PlacePicker } from './Ballot';
import { Poem } from './Poem';
import { PoemReader, type ReadPoem } from './PoemReader';
import { SealedPoems } from './SealedPoems';
import type { Contest, Entry } from './types';
import { useBallot } from './useBallot';

/** The poems of a contest: sealed while they are being sent, then open to read and to vote for. */
export function Entries({ contest, signedIn }: { contest: Contest; signedIn: boolean }) {
  const entries = useEntries(contest.slug);
  const [reading, setReading] = useState<string | null>(null);
  if (entries.isPending) return <Skeleton count={3} />;
  if (entries.isError)
    return (
      <ErrorState
        compact
        title="Вірші не завантажились"
        text={entries.error.message}
        onRetry={() => void entries.refetch()}
      />
    );
  const list = entries.data;
  if (contest.phase === 'submissions')
    return (
      <div className="contest-verses">
        <SealedPoems contest={contest} />
        {signedIn ? null : (
          <ButtonLink to="/sign-in" look="secondary" className="justify-self-center">
            Увійти, щоб додати вірш
          </ButtonLink>
        )}
        {list.length ? (
          <ul className="poems" aria-label={contest.can_manage ? 'Подані вірші' : 'Твої вірші'}>
            {list.map((entry) => (
              <Poem
                key={entry.id}
                contest={contest}
                entry={entry}
                onRead={() => {
                  setReading(entry.id);
                }}
              />
            ))}
          </ul>
        ) : null}
        {reading ? <PoemReader poems={list.map(asRead)} at={reading} onAt={setReading} /> : null}
      </div>
    );
  if (!list.length)
    return (
      <Empty title="Віршів немає">
        <p>На цей конкурс ніхто не подав творів.</p>
      </Empty>
    );
  return <OpenPoems contest={contest} list={list} signedIn={signedIn} />;
}

const asRead = (entry: Entry): ReadPoem => ({
  id: entry.id,
  title: entry.title,
  body: entry.body,
  author: entry.author?.alias,
});

function OpenPoems({
  contest,
  list,
  signedIn,
}: {
  contest: Contest;
  list: Entry[];
  signedIn: boolean;
}) {
  const ballot = useBallot(contest, list, signedIn);
  const [reading, setReading] = useState<string | null>(null);
  const voting = contest.status === 'published' && contest.phase === 'voting';
  const sent = contest.my_ballot;
  const cast = sent ? [sent.first, sent.second, sent.third] : [];
  const titleOf = (id: string) => list.find((item) => item.id === id)?.title ?? 'твір прибрано';

  return (
    <div className="contest-verses">
      {voting && !signedIn ? (
        <Notice title="Щоб голосувати, увійди">
          <Link to="/sign-in" className="font-medium text-margin underline">
            Увійти
          </Link>
        </Notice>
      ) : null}
      {voting && sent ? <BallotCast contest={contest} cast={cast} titleOf={titleOf} /> : null}
      {ballot.open ? (
        <p className="ballot-hint">
          Познач {ballot.needed === 1 ? 'один вірш' : `${String(ballot.needed)} різні вірші`}. Щоб
          зняти позначку, натисни її ще раз. Бюлетень один і остаточний.
        </p>
      ) : null}
      <ul className="poems">
        {list.map((entry) => (
          <Poem
            key={entry.id}
            contest={contest}
            entry={entry}
            chosen={ballot.open && ballot.chosen.includes(entry.id)}
            cast={cast.indexOf(entry.id)}
            onRead={() => {
              setReading(entry.id);
            }}
          >
            {ballot.open && !entry.mine && entry.status === 'active' ? (
              <PlacePicker entry={entry} ballot={ballot} />
            ) : null}
          </Poem>
        ))}
      </ul>
      {ballot.open ? <BallotBar contest={contest} ballot={ballot} titleOf={titleOf} /> : null}
      {reading ? (
        <PoemReader
          poems={list.map(asRead)}
          at={reading}
          onAt={setReading}
          actions={(id) => {
            const entry = list.find((item) => item.id === id);
            return ballot.open && entry && !entry.mine && entry.status === 'active' ? (
              <PlacePicker entry={entry} ballot={ballot} />
            ) : null;
          }}
        />
      ) : null}
    </div>
  );
}
