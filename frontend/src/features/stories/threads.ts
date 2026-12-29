import type { components } from '@/shared/api/schema';

export type StoryComment = components['schemas']['StoryCommentOut'];

export interface Thread {
  first: StoryComment;
  /** Answers to it and to one another, in the order they were written. */
  replies: { comment: StoryComment; to: string; body: string }[];
}

const ADDRESSED = /^@([\p{L}\p{N}_-]+)[\s,:]+(?=\S)/u;

/**
 * An answer is a comment that opens with the @name of someone who has written here before: it stands
 * under the latest words of that person. Everything else begins a thread of its own.
 */
export function threadsOf(comments: StoryComment[]): Thread[] {
  const threads: Thread[] = [];
  const latest = new Map<string, { thread: Thread; alias: string }>();
  const inOrder = [...comments].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  for (const comment of inOrder) {
    const address = ADDRESSED.exec(comment.body);
    const asked = address?.[1] ? latest.get(address[1]) : undefined;
    let thread = asked?.thread;
    if (address && asked && thread) {
      thread.replies.push({
        comment,
        to: asked.alias,
        body: comment.body.slice(address[0].length),
      });
    } else {
      thread = { first: comment, replies: [] };
      threads.push(thread);
    }
    latest.set(comment.author.slug, { thread, alias: comment.author.alias });
  }
  return threads;
}
