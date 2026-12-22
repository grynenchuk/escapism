import './poems.css';

import { BookOpen } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Notice } from '@/shared/components/Notice';

import { EntryForm } from './EntryForm';
import { PLACES } from './labels';
import { PoemActions } from './PoemActions';
import { isLong, readShare } from './reading';
import type { Contest, Entry } from './types';
import { Verse } from './Verse';

/**
 * One entry on its own leaf. A long one stays folded and opens in the reader, so that it never stretches
 * the page. What a reader does with it, such as giving a place, is passed in.
 */
export function Poem({
  contest,
  entry,
  chosen = false,
  cast = -1,
  onRead,
  children,
}: {
  contest: Contest;
  entry: Entry;
  chosen?: boolean;
  /** The place this poem holds in the reader's sent ballot, or -1. */
  cast?: number;
  onRead: () => void;
  children?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const long = isLong(entry.body);
  const share = long ? readShare(entry.id) : 0;

  if (editing)
    return (
      <li>
        <EntryForm
          contest={contest}
          entry={entry}
          onDone={() => {
            setEditing(false);
          }}
        />
      </li>
    );

  return (
    <li
      id={`poem-${entry.id}`}
      tabIndex={-1}
      className="poem"
      data-chosen={chosen || cast >= 0 || undefined}
    >
      {cast >= 0 ? <p className="poem-mark">Твоє {PLACES[cast]}</p> : null}
      {entry.mine ? <p className="poem-own">Твій вірш</p> : null}
      {entry.status === 'active' ? null : (
        <Notice tone="warning" title="Заявку прибрано">
          {entry.removed_reason}
        </Notice>
      )}
      <Verse
        heading="h3"
        title={entry.title}
        body={entry.body}
        folded={long}
        author={
          entry.author ? (
            <>
              <Link to={`/authors/${entry.author.slug}`}>{entry.author.alias}</Link>
              <UserBadge appearance={entry.author.appearance} />
            </>
          ) : null
        }
      />
      {long ? (
        <button type="button" className="poem-unfold" onClick={onRead}>
          <BookOpen aria-hidden="true" size={16} />
          {share >= 0.98
            ? 'Прочитати ще раз'
            : share > 0.02
              ? `Читати далі · ${String(Math.round(share * 100))}%`
              : 'Читати повністю'}
        </button>
      ) : null}
      {children}
      <PoemActions
        contest={contest}
        entry={entry}
        onEdit={() => {
          setEditing(true);
        }}
      />
    </li>
  );
}
