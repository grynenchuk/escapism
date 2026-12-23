import './message-item.css';

import { Check, CheckCheck } from 'lucide-react';

import type { components } from '@/shared/api/schema';
import { RichText } from '@/shared/components/RichText';
import { plain } from '@/shared/lib/rich';

import { type Attached, Attachment, attachedName } from './Attachment';
import { MessageShell } from './MessageShell';
import { type ReactionKind, REACTIONS } from './reactions';
import { jumpTo } from './useChatScroll';

/** What a message looks like, in a private conversation and in a community alike. */
export interface ShownMessage {
  id: string;
  body: string;
  mine: boolean;
  edited?: boolean;
  read?: boolean;
  reply_to?: components['schemas']['QuoteOut'] | null;
  reactions?: components['schemas']['MessageReactionOut'][];
  attachment?: Attached | null;
}

export interface MessageActions {
  edit: (body: string, done: () => void) => void;
  react: (kind: ReactionKind | null) => void;
  remove: () => void;
  busy: boolean;
}

/** One message of a private conversation or a community thread. */
export function MessageItem({
  message,
  actions,
  onReply,
  onEdit,
  tabbable = false,
  canDelete = message.mine,
  receipt = false,
}: {
  message: ShownMessage;
  actions: MessageActions;
  onReply: () => void;
  /** The text is changed in the field at the foot of the chat. */
  onEdit: () => void;
  tabbable?: boolean;
  canDelete?: boolean;
  /** Ticks under one's own message; only a conversation of two knows who has read it. */
  receipt?: boolean;
}) {
  const reactions = message.reactions ?? [];
  const chosen = reactions.filter((r) => r.mine).map((r) => r.kind);
  const choose = (kind: ReactionKind) => {
    actions.react(chosen.includes(kind) ? null : kind);
  };
  const quote = message.reply_to;
  const attached = message.attachment;

  return (
    <div className="msg-one">
      <MessageShell
        id={message.id}
        text={message.body || (attached ? attachedName(attached) : '')}
        copyable={message.body !== ''}
        chosen={chosen}
        canEdit={message.mine && message.body !== ''}
        canDelete={canDelete}
        busy={actions.busy}
        tabbable={tabbable}
        onReact={choose}
        onReply={onReply}
        onEdit={onEdit}
        onRemove={actions.remove}
      >
        <div className="msg-bubble">
          {quote ? (
            <button
              type="button"
              className="msg-quote"
              tabIndex={-1}
              title="До повідомлення"
              onClick={(event) => {
                jumpTo(event.currentTarget, quote.id);
              }}
            >
              <b>{quote.mine ? 'Ви' : quote.author || 'Співрозмовник'}</b>
              <span>{plain(quote.body)}</span>
            </button>
          ) : null}
          {attached ? <Attachment attachment={attached} /> : null}
          {message.body ? (
            <p>
              <RichText text={message.body} mentions />
            </p>
          ) : null}
        </div>
      </MessageShell>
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
                <found.Icon aria-hidden="true" size={15} /> {reaction.count}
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
