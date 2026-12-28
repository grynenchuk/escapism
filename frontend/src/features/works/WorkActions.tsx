import './work-actions.css';

import { Bookmark, Check, Link2, MessageCircle, Repeat2, Send } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';

import { useMe } from '@/features/auth/session';
import { ShareToStory } from '@/features/stories/ShareToStory';
import type { components } from '@/shared/api/schema';
import { shareLink } from '@/shared/lib/shareLink';

import { JoinDialog } from './JoinDialog';
import { LikeHeart } from './LikeHeart';
import { WorkMenu } from './WorkMenu';
import { useWorkMarks } from './marks';

type Work = components['schemas']['AuthorWorkCard'];

const COMPACT = new Intl.NumberFormat('uk-UA', { notation: 'compact' });

/** Everything a reader can do with a work without opening it: like, discuss, share, save. */
export function WorkActions({
  work,
  onDiscuss,
  onDeleted,
}: {
  work: Work;
  onDiscuss: () => void;
  /** Called when the reader deletes a work of their own from here. */
  onDeleted?: () => unknown;
}) {
  const me = useMe().data;
  const { liked, saved, reposted, toggleLike, toggleSave, toggleRepost } = useWorkMarks(work.slug, {
    liked: work.liked,
    saved: work.saved,
    reposted: work.reposted,
  });
  const [asking, setAsking] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const gate = (why: string, run: () => void) => {
    if (me === null) setAsking(why);
    else run();
  };
  // The server counted the reader's own mark as it was then; the buttons know it as it is now.
  const likes = work.like_count - Number(work.liked) + Number(liked);
  const reposts = work.repost_count - Number(work.reposted) + Number(reposted);

  const [burst, setBurst] = useState(false);

  const share = async () => {
    const url = `${window.location.origin}/works/${work.slug}`;
    if (!(await shareLink(url, work.title))) return;
    setCopied(true);
    window.setTimeout(() => {
      setCopied(false);
    }, 1600);
  };

  return (
    <div className="work-actions" role="group" aria-label={`Дії з твором «${work.title}»`}>
      <button
        type="button"
        className="is-like"
        aria-pressed={liked}
        aria-label={`Подобається: ${String(likes)}`}
        title="Подобається"
        onClick={() => {
          gate('вподобати твір', () => {
            setBurst(!liked);
            toggleLike();
          });
        }}
      >
        <LikeHeart liked={liked} burst={burst} />
        {likes ? <span>{COMPACT.format(likes)}</span> : null}
      </button>
      <button
        type="button"
        aria-label={`Коментарі: ${String(work.comment_count)}`}
        title="Коментарі"
        onClick={onDiscuss}
      >
        <MessageCircle aria-hidden="true" size={18} />
        {work.comment_count ? <span>{COMPACT.format(work.comment_count)}</span> : null}
      </button>
      {/* One's own work is on one's page already: only the number of reposts is of interest. */}
      {me?.slug === work.author.slug ? (
        reposts ? (
          <span className="work-actions-fact" title="Поширили на своїх сторінках">
            <Repeat2 role="img" aria-label="Поширень" size={18} />
            <span>{COMPACT.format(reposts)}</span>
          </span>
        ) : null
      ) : (
        <button
          type="button"
          aria-pressed={reposted}
          aria-label={`Поширити на своїй сторінці: ${String(reposts)}`}
          title={reposted ? 'Прибрати зі своєї сторінки' : 'Поширити на своїй сторінці'}
          onClick={() => {
            gate('поширити твір на своїй сторінці', toggleRepost);
          }}
        >
          <Repeat2 aria-hidden="true" size={18} />
          {reposts ? <span>{COMPACT.format(reposts)}</span> : null}
        </button>
      )}
      <span className="work-actions-gap" />
      <button
        type="button"
        aria-pressed={saved}
        aria-label="Зберегти на полицю"
        title={saved ? 'На полиці' : 'Зберегти на полицю'}
        onClick={() => {
          gate('зберегти твір на полицю', toggleSave);
        }}
      >
        <Bookmark aria-hidden="true" size={18} fill={saved ? 'currentColor' : 'none'} />
      </button>
      <ShareToStory work={work} label={`Поділитися твором «${work.title}» в історії`}>
        <Send aria-hidden="true" size={18} />
      </ShareToStory>
      <button
        type="button"
        aria-label="Поділитися посиланням"
        title="Поділитися посиланням"
        onClick={() => void share()}
      >
        {copied ? <Check aria-hidden="true" size={18} /> : <Link2 aria-hidden="true" size={18} />}
      </button>
      <WorkMenu work={work} onDeleted={onDeleted} />
      <span role="status" className="sr-only">
        {copied ? 'Посилання скопійовано' : ''}
      </span>
      {asking
        ? createPortal(
            <JoinDialog
              why={asking}
              onClose={() => {
                setAsking(null);
              }}
            />,
            document.body,
          )
        : null}
    </div>
  );
}
