import './message-item.css';

import {
  BookOpen,
  Check,
  CheckCheck,
  Copy,
  Flame,
  Heart,
  Laugh,
  type LucideIcon,
  MoreHorizontal,
  Pencil,
  Reply,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';

import type { components } from '@/shared/api/schema';

type Kind = components['schemas']['MessageReactionKind'];

/** What a message looks like, in a private conversation and in a community alike. */
export interface ShownMessage {
  id: string;
  body: string;
  mine: boolean;
  edited?: boolean;
  read?: boolean;
  reply_to?: components['schemas']['QuoteOut'] | null;
  reactions?: components['schemas']['MessageReactionOut'][];
}

export interface MessageActions {
  edit: (body: string, done: () => void) => void;
  react: (kind: Kind | null) => void;
  remove: () => void;
  busy: boolean;
}

const REACTIONS: { kind: Kind; label: string; Icon: LucideIcon }[] = [
  { kind: 'like', label: 'Подобається', Icon: Heart },
  { kind: 'fire', label: 'Вогонь', Icon: Flame },
  { kind: 'laugh', label: 'Смішно', Icon: Laugh },
  { kind: 'bravo', label: 'Браво', Icon: ThumbsUp },
  { kind: 'book', label: 'До читання', Icon: BookOpen },
];

/** One message with everything that can be done to it. */
export function MessageItem({
  message,
  actions,
  onReply,
  canDelete = message.mine,
  receipt = false,
}: {
  message: ShownMessage;
  actions: MessageActions;
  onReply: () => void;
  canDelete?: boolean;
  /** Ticks under one's own message; only a conversation of two knows who has read it. */
  receipt?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const reactions = message.reactions ?? [];

  const choose = (kind: Kind) => {
    const taken = reactions.some((r) => r.kind === kind && r.mine);
    actions.react(taken ? null : kind);
    setOpen(false);
  };

  if (draft !== null)
    return (
      <form
        className="msg-edit"
        onSubmit={(event) => {
          event.preventDefault();
          const body = draft.trim();
          if (!body || actions.busy) return;
          actions.edit(body, () => {
            setDraft(null);
          });
        }}
      >
        <textarea
          aria-label="Редагувати повідомлення"
          maxLength={2000}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
        <button type="submit" aria-label="Зберегти" disabled={!draft.trim() || actions.busy}>
          <Check size={16} />
        </button>
        <button
          type="button"
          aria-label="Скасувати"
          onClick={() => {
            setDraft(null);
          }}
        >
          <X size={16} />
        </button>
      </form>
    );

  return (
    <div className="msg-one" data-open={open || undefined}>
      <div className="msg-item">
        <div className="msg-bubble">
          {message.reply_to ? (
            <blockquote className="msg-quote">
              <b>{message.reply_to.mine ? 'Ви' : message.reply_to.author || 'Співрозмовник'}</b>
              <span>{message.reply_to.body}</span>
            </blockquote>
          ) : null}
          <p>{message.body}</p>
        </div>
        <button
          type="button"
          className="msg-more"
          aria-label="Дії з повідомленням"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <MoreHorizontal aria-hidden="true" size={16} />
        </button>
      </div>
      <div className="msg-actions" role="group" aria-label="Дії">
        {REACTIONS.map(({ kind, label, Icon }) => (
          <button
            key={kind}
            type="button"
            data-kind={kind}
            aria-label={label}
            title={label}
            onClick={() => {
              choose(kind);
            }}
          >
            <Icon aria-hidden="true" size={15} />
          </button>
        ))}
        <span aria-hidden="true" />
        <button
          type="button"
          aria-label="Відповісти"
          title="Відповісти"
          onClick={() => {
            onReply();
            setOpen(false);
          }}
        >
          <Reply aria-hidden="true" size={15} />
        </button>
        <button
          type="button"
          aria-label="Копіювати"
          title="Копіювати"
          onClick={() => {
            void navigator.clipboard.writeText(message.body);
            setOpen(false);
          }}
        >
          <Copy aria-hidden="true" size={15} />
        </button>
        {message.mine ? (
          <button
            type="button"
            aria-label="Редагувати повідомлення"
            title="Редагувати"
            onClick={() => {
              setDraft(message.body);
              setOpen(false);
            }}
          >
            <Pencil aria-hidden="true" size={15} />
          </button>
        ) : null}
        {canDelete ? (
          <button
            type="button"
            aria-label="Видалити повідомлення"
            title="Видалити"
            disabled={actions.busy}
            onClick={() => {
              if (window.confirm('Видалити повідомлення для всіх?')) actions.remove();
            }}
          >
            <Trash2 aria-hidden="true" size={15} />
          </button>
        ) : null}
      </div>
      {reactions.length ? (
        <div className="msg-reactions">
          {reactions.map((reaction) => {
            const found = REACTIONS.find((r) => r.kind === reaction.kind);
            if (!found) return null;
            return (
              <button
                key={reaction.kind}
                type="button"
                data-kind={reaction.kind}
                aria-pressed={reaction.mine}
                aria-label={`${found.label}: ${String(reaction.count)}`}
                onClick={() => {
                  choose(found.kind);
                }}
              >
                <found.Icon aria-hidden="true" size={14} /> {reaction.count}
              </button>
            );
          })}
        </div>
      ) : null}
      {message.edited || (receipt && message.mine) ? (
        <small className="msg-state">
          {message.edited ? 'змінено' : null}
          {receipt && message.mine ? (
            message.read ? (
              <CheckCheck role="img" aria-label="Прочитано" size={14} />
            ) : (
              <Check role="img" aria-label="Надіслано" size={14} />
            )
          ) : null}
        </small>
      ) : null}
    </div>
  );
}
