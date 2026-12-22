import './poems.css';

import { ChevronDown } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Notice } from '@/shared/components/Notice';

import { EntryForm } from './EntryForm';
import { PLACES } from './labels';
import { PoemActions } from './PoemActions';
import type { Contest, Entry } from './types';
import { Verse } from './Verse';

// Longer poems are folded so that a list of hundreds stays readable.
const FOLD_LINES = 14;
const FOLD_CHARS = 700;

/** One entry on its own leaf. What a reader does with it, such as giving a place, is passed in. */
export function Poem({
  contest,
  entry,
  chosen = false,
  cast = -1,
  children,
}: {
  contest: Contest;
  entry: Entry;
  chosen?: boolean;
  /** The place this poem holds in the reader's sent ballot, or -1. */
  cast?: number;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const long = entry.body.length > FOLD_CHARS || entry.body.split('\n').length > FOLD_LINES;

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
      data-open={(long && open) || undefined}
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
        folded={long && !open}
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
        <button
          type="button"
          aria-expanded={open}
          className="poem-unfold"
          onClick={(event) => {
            // Folding a very long poem would leave the reader far below it.
            if (open) event.currentTarget.closest('li')?.scrollIntoView({ block: 'start' });
            setOpen(!open);
          }}
        >
          {open ? 'Згорнути' : 'Читати весь вірш'}
          <ChevronDown aria-hidden="true" size={16} />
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
