import './message-item.css';

import { Celebration } from '@/features/reactions/Celebration';
import type { components } from '@/shared/api/schema';

import { type ReactionKind, REACTIONS } from './reactions';

/** The pills with the reactions to one message, the same in every chat. */
export function MessageReactions({
  reactions,
  given,
  onToggle,
}: {
  reactions: components['schemas']['MessageReactionOut'][];
  /** The one the reader has just given here. */
  given?: ReactionKind | null;
  onToggle: (kind: ReactionKind) => void;
}) {
  if (!reactions.length) return null;
  return (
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
              onToggle(found.kind);
            }}
          >
            <found.Icon aria-hidden="true" size={18} /> {reaction.count}
            {reaction.mine && given === found.kind ? (
              <Celebration
                kind={
                  found.kind === 'like' ? 'heart' : found.kind === 'bravo' ? 'thumb' : found.kind
                }
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
