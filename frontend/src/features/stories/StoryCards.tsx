import { ArrowRight, BookOpen, Quote } from 'lucide-react';
import type { CSSProperties } from 'react';

import { Avatar, hue } from '@/features/shell/AppShell';
import { UserBadge } from '@/features/economy/Cosmetics';
import { RichPreview } from '@/shared/components/RichText';
import { coverImage } from '@/shared/lib/coverImage';

import type { StoryPost } from './api';
import type { StoryWork } from './StoryStage';

/*
 * What a story is told about, as a card in the dark with a line of gold. Drawn the same in the editor, in
 * the viewer and in the windows that share: only the frame around it is a link or not.
 */

/** A post or a comment: whose words they are and the words themselves. */
export function PostFace({ post }: { post: StoryPost }) {
  return (
    <span className="st-post">
      <Quote className="st-post-mark" aria-hidden="true" />
      <span className="st-post-author">
        <Avatar name={post.author.alias} size="sm" appearance={post.author.appearance} />
        <span>
          <strong>
            {post.author.alias}
            <UserBadge appearance={post.author.appearance} size={14} />
          </strong>
          <small>
            {post.work_title
              ? `про твір «${post.work_title}»`
              : post.comment
                ? 'коментар'
                : 'допис'}
          </small>
        </span>
      </span>
      {post.title ? <strong className="st-post-title">{post.title}</strong> : null}
      {post.text ? (
        <span className="st-post-text">
          <RichPreview text={post.text} compact />
        </span>
      ) : null}
      <span className="st-card-go">
        {post.comment ? 'До розмови' : 'Відкрити допис'} <ArrowRight aria-hidden="true" />
      </span>
    </span>
  );
}

export function WorkFace({ work, about }: { work: StoryWork; about?: string | undefined }) {
  return (
    <span className="st-work">
      <i style={{ '--h': hue(work.title), ...coverImage(work.cover_url) } as CSSProperties}>
        {work.cover_url ? null : <BookOpen aria-hidden="true" />}
      </i>
      <span>
        <small>{about ?? 'Твір'}</small>
        <strong>{work.title}</strong>
        <small>{work.author.alias}</small>
        <span className="st-card-go">
          Відкрити твір <ArrowRight aria-hidden="true" />
        </span>
      </span>
    </span>
  );
}
