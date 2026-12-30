import './message-item.css';

import { Check, CheckCheck, Clock } from 'lucide-react';

import type { components } from '@/shared/api/schema';
import { isOutgoing, type Outgoing } from '@/shared/api/outgoing';
import { NotSent } from '@/shared/components/NotSent';
import { RichText } from '@/shared/components/RichText';
import { plain } from '@/shared/lib/rich';

import { type Attached, Attachment, attachedName } from './Attachment';
import { MessageReactions } from './MessageReactions';
import { MessageShell } from './MessageShell';
import type { ReactionKind } from './reactions';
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
  onHide,
  tabbable = false,
  canDelete = message.mine,
  receipt = false,
  outgoing,
}: {
  message: ShownMessage;
  actions: MessageActions;
  onReply: () => void;
  /** The text is changed in the field at the foot of the chat. */
  onEdit: () => void;
  onHide: () => void;
  tabbable?: boolean;
  canDelete?: boolean;
  /** Ticks under one's own message; only a conversation of two knows who has read it. */
  receipt?: boolean;
  /** The message while it is on its way, or did not get there. */
  outgoing?: Outgoing<unknown> | undefined;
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
        onHide={onHide}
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
      <MessageReactions reactions={reactions} onToggle={choose} />
      {outgoing?.failed ? (
        <NotSent item={outgoing} />
      ) : message.edited || (receipt && message.mine) ? (
        <small className="msg-state">
          {message.edited ? 'змінено' : null}
          {receipt && message.mine ? (
            isOutgoing(message.id) ? (
              <Clock role="img" aria-label="Надсилається" size={14} />
            ) : message.read ? (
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
