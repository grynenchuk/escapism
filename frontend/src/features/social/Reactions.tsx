import { SmilePlus } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';
import { Celebration } from '@/features/reactions/Celebration';
import { BOUGHT_REACTIONS, POETIC_REACTIONS } from '@/features/reactions/kinds';
import { useCanPick } from '@/features/reactions/owned';
import { PoeticIcon } from '@/features/reactions/PoeticIcon';
import { useIsPremium } from '@/features/premium/api';

import { type Post, type ReactionKind, useReact } from './social';

const KINDS: { kind: ReactionKind; icon: ReactNode; label: string; premium?: boolean }[] = [
  { kind: 'like', icon: <PoeticIcon kind="thumb" />, label: 'Подобається' },
  { kind: 'love', icon: <PoeticIcon kind="heart" />, label: 'Чудово' },
  { kind: 'laugh', icon: <PoeticIcon kind="laugh" />, label: 'Смішно' },
  { kind: 'wow', icon: <PoeticIcon kind="wow" />, label: 'Вражає' },
  { kind: 'support', icon: <PoeticIcon kind="support" />, label: 'Підтримую' },
  { kind: 'fire', icon: <PoeticIcon kind="fire" />, label: 'Вогонь', premium: true },
  { kind: 'crown', icon: <PoeticIcon kind="crown" />, label: 'Корона', premium: true },
  { kind: 'sparkle', icon: <PoeticIcon kind="sparkle" />, label: 'Сяйво', premium: true },
  { kind: 'rofl', icon: <PoeticIcon kind="rofl" />, label: 'Регочу', premium: true },
  { kind: 'melt', icon: <PoeticIcon kind="melt" />, label: 'Тану', premium: true },
  { kind: 'quill', icon: <PoeticIcon kind="quill" />, label: 'Перо', premium: true },
  ...[...POETIC_REACTIONS, ...BOUGHT_REACTIONS].map(({ kind, label }) => ({
    kind,
    label,
    icon: <PoeticIcon kind={kind} />,
  })),
];

/** One reaction by its name on the server; nothing for a name this version does not know. */
export function ReactionIcon({ kind }: { kind: string }) {
  const found = KINDS.find((one) => one.kind === kind);
  return found ? (
    <span className="sp-face" role="img" aria-label={found.label} title={found.label}>
      {found.icon}
    </span>
  ) : null;
}

/**
 * The reactions a post has beside the heart, and a small row to choose one's own. The like is the
 * heart's own business.
 */
export function Reactions({ post }: { post: Post }) {
  const react = useReact();
  const signedIn = Boolean(useMe().data);
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  // The reaction just given here: its moment is played where it stands.
  const [given, setGiven] = useState('');
  const premium = useIsPremium();
  const root = useRef<HTMLSpanElement>(null);
  const canPick = useCanPick(open && signedIn);

  // The choice lies over the page, so a tap elsewhere or Escape puts it away.
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const choose = (kind: ReactionKind) => {
    setOpen(false);
    if (!signedIn) {
      const next = `${location.pathname}${location.search}`;
      void navigate(`/sign-in?${new URLSearchParams({ next }).toString()}`);
      return;
    }
    const mine = post.my_reaction === kind;
    // Taking one's own back is always allowed, also after Premium has ended.
    if (!mine && !premium && KINDS.some((one) => one.kind === kind && one.premium)) {
      void navigate('/premium');
      return;
    }
    setGiven(mine ? '' : kind);
    react.mutate({ id: post.id, kind: mine ? null : kind });
  };

  return (
    <span className="sp-reactions" ref={root}>
      {KINDS.filter(({ kind }) => kind !== 'like' && post.reactions[kind]).map(
        ({ kind, icon, label }) => (
          <button
            key={kind}
            type="button"
            className="sp-reaction"
            data-kind={kind}
            aria-pressed={post.my_reaction === kind}
            aria-label={`${label}: ${String(post.reactions[kind])}`}
            onClick={() => {
              choose(kind);
            }}
          >
            <span className="sp-face" aria-hidden="true">
              {icon}
            </span>{' '}
            {post.reactions[kind]}
            {given === kind ? <Celebration kind={kind === 'love' ? 'heart' : kind} /> : null}
          </button>
        ),
      )}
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
          {KINDS.filter(({ kind }) => kind !== 'like' && canPick(kind)).map(
            ({ kind, icon, label, premium: paid }) => (
              <button
                key={kind}
                type="button"
                data-kind={kind}
                className={paid && !premium ? 'is-locked' : undefined}
                aria-label={paid && !premium ? `${label} — з Преміумом` : label}
                title={paid && !premium ? `${label} — з Преміумом` : label}
                aria-pressed={post.my_reaction === kind}
                onClick={() => {
                  choose(kind);
                }}
              >
                <span className="sp-face" aria-hidden="true">
                  {icon}
                </span>
              </button>
            ),
          )}
          <Link to="/shop#reactions" className="sp-reaction-more">
            Ще реакції ✦
          </Link>
        </span>
      ) : null}
    </span>
  );
}
