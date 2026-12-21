import { SmilePlus } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';

import { type Post, type ReactionKind, useReact } from './social';

const KINDS: { kind: ReactionKind; icon: string; label: string }[] = [
  { kind: 'like', icon: '👍', label: 'Подобається' },
  { kind: 'love', icon: '❤️', label: 'Чудово' },
  { kind: 'laugh', icon: '😄', label: 'Смішно' },
  { kind: 'wow', icon: '😮', label: 'Вражає' },
  { kind: 'support', icon: '🤝', label: 'Підтримую' },
];

/** The reactions a post has, and a small row to choose one's own. */
export function Reactions({ post }: { post: Post }) {
  const react = useReact();
  const signedIn = Boolean(useMe().data);
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  const choose = (kind: ReactionKind) => {
    setOpen(false);
    if (!signedIn) {
      const next = `${location.pathname}${location.search}`;
      void navigate(`/sign-in?${new URLSearchParams({ next }).toString()}`);
      return;
    }
    react.mutate({ id: post.id, kind: post.my_reaction === kind ? null : kind });
  };

  return (
    <span className="sp-reactions">
      {KINDS.filter(({ kind }) => post.reactions[kind]).map(({ kind, icon, label }) => (
        <button
          key={kind}
          type="button"
          className="sp-reaction"
          aria-pressed={post.my_reaction === kind}
          aria-label={`${label}: ${String(post.reactions[kind])}`}
          onClick={() => {
            choose(kind);
          }}
        >
          <span aria-hidden="true">{icon}</span> {post.reactions[kind]}
        </button>
      ))}
      <button
        type="button"
        className="sp-action"
        aria-label="Додати реакцію"
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value);
        }}
      >
        <SmilePlus aria-hidden="true" size={19} />
      </button>
      {open ? (
        <span className="sp-reaction-picker" role="group" aria-label="Реакції">
          {KINDS.map(({ kind, icon, label }) => (
            <button
              key={kind}
              type="button"
              aria-label={label}
              aria-pressed={post.my_reaction === kind}
              onClick={() => {
                choose(kind);
              }}
            >
              <span aria-hidden="true">{icon}</span>
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}
