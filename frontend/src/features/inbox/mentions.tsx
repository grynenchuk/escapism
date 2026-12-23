import './mentions.css';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type RefObject, useState } from 'react';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import type { RichFieldElement } from '@/shared/components/RichField';
import { api, unwrap } from '@/shared/api/client';

export interface Person {
  alias: string;
  slug: string;
  appearance: Record<string, string>;
}

/** An @ with the first letters of a name or an address, right before the caret and not inside a word. */
const TRIGGER = /(?:^|[^\p{L}\p{N}_@])@([\p{L}\p{N}_-]{0,40})$/u;
const MOST_SHOWN = 6;

/** Keeps the suggestions of the field a person is typing @ in. */
export function useMentions({
  field,
  value,
  write,
  community,
}: {
  field: RefObject<HTMLTextAreaElement | RichFieldElement | null>;
  value: string;
  write: (next: string) => void;
  /** In a community's chat the suggestions are its members. */
  community?: string | undefined;
}) {
  const [caret, setCaret] = useState(0);
  const [dismissed, setDismissed] = useState(-1);
  const [chosen, setChosen] = useState({ query: '', index: 0 });

  const head = value.slice(0, caret);
  const found = TRIGGER.exec(head);
  const query = found?.[1] ?? null;
  const start = found ? head.length - (found[1] ?? '').length - 1 : -1;
  const open = query !== null && dismissed !== start;

  const people = useQuery({
    queryKey: ['mentionable', community ?? '', query ?? ''],
    queryFn: async (): Promise<Person[]> => {
      const text = query ?? '';
      if (community)
        return unwrap(
          api.GET('/api/v1/communities/{slug}/topics/mentionable', {
            params: { path: { slug: community }, query: { q: text } },
          }),
        );
      return unwrap(api.GET('/api/v1/people', { params: { query: { q: text } } }));
    },
    enabled: open,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
  const list = open ? (people.data ?? []).slice(0, MOST_SHOWN) : [];
  const index = chosen.query === query ? Math.min(chosen.index, Math.max(list.length - 1, 0)) : 0;

  const pick = (person: Person) => {
    const el = field.current;
    const next = `${value.slice(0, start)}@${person.slug} ${value.slice(caret)}`;
    const at = start + person.slug.length + 2;
    write(next);
    setCaret(at);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at, at);
    });
  };

  return {
    list,
    index,
    open: list.length > 0,
    /** Call from the field's change and select events. */
    track: (el: { selectionStart: number }) => {
      setCaret(el.selectionStart);
    },
    hover: (at: number) => {
      setChosen({ query: query ?? '', index: at });
    },
    pick,
    /** Returns true when the key was meant for the list, so the field leaves it alone. */
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>): boolean => {
      if (!list.length || event.nativeEvent.isComposing) return false;
      const move = (to: number) => {
        event.preventDefault();
        setChosen({ query: query ?? '', index: (to + list.length) % list.length });
      };
      if (event.key === 'ArrowDown') move(index + 1);
      else if (event.key === 'ArrowUp') move(index - 1);
      else if (event.key === 'Enter' || event.key === 'Tab') {
        const person = list[index];
        if (!person) return false;
        event.preventDefault();
        pick(person);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        setDismissed(start);
      } else return false;
      return true;
    },
  };
}

/** The people to choose from, under or above the field. Taps must not close the phone's keyboard. */
export function MentionList({
  mentions,
  label = 'Кого згадати',
}: {
  mentions: ReturnType<typeof useMentions>;
  label?: string;
}) {
  if (!mentions.open) return null;
  return (
    <div className="mention-list" role="listbox" aria-label={label}>
      {mentions.list.map((person, at) => (
        <button
          key={person.slug}
          type="button"
          role="option"
          aria-selected={at === mentions.index}
          tabIndex={-1}
          className={at === mentions.index ? 'is-active' : ''}
          onPointerDown={(event) => {
            event.preventDefault();
          }}
          onMouseEnter={() => {
            mentions.hover(at);
          }}
          onClick={() => {
            mentions.pick(person);
          }}
        >
          <Avatar name={person.alias} size="sm" appearance={person.appearance} />
          <span>
            <strong>
              {person.alias}
              <UserBadge appearance={person.appearance} size={14} />
            </strong>
            <small>@{person.slug}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
