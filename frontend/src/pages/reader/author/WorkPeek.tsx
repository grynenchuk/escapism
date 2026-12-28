import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

import { useMe } from '@/features/auth/session';
import { WorkDiscussion } from '@/features/social/WorkDiscussion';
import { JoinDialog } from '@/features/works/JoinDialog';
import { WorkActions } from '@/features/works/WorkActions';
import { QuickView } from '@/pages/public/QuickView';
import type { components } from '@/shared/api/schema';

type Work = components['schemas']['AuthorWorkCard'];

/** The work looked at, and whether for its comments. */
export interface Peek {
  work: Work;
  talk: boolean;
}

/** Scrolls only the text: scrollIntoView would also shift the window around it. */
const toTalk = (behavior: ScrollBehavior) => {
  const box = document.querySelector('.qv-scroll');
  const talk = box?.querySelector('#discussion');
  if (!box || !talk) return;
  const away = talk.getBoundingClientRect().top - box.getBoundingClientRect().top;
  box.scrollTo({ top: box.scrollTop + away - 16, behavior });
};

/** The look inside a work on a person's page: its text, its comments and everything to do with it. */
export function WorkPeek({
  peek,
  works,
  state,
  showAuthor = false,
  onClose,
}: {
  peek: Peek;
  /** The list it was opened from: its numbers may have changed since. */
  works: Work[] | undefined;
  state: unknown;
  showAuthor?: boolean;
  onClose: () => void;
}) {
  const work = works?.find((one) => one.id === peek.work.id) ?? peek.work;
  // A link inside may lead to this very page: the window must not stay over it.
  const { key } = useLocation();
  const opened = useRef(key);
  useEffect(() => {
    if (opened.current !== key) onClose();
  }, [key, onClose]);
  return (
    <QuickView
      work={work}
      to={`/works/${work.slug}`}
      state={state}
      showAuthor={showAuthor}
      onClose={onClose}
      actions={
        <WorkActions
          work={work}
          onDeleted={onClose}
          onDiscuss={() => {
            toTalk('smooth');
          }}
        />
      }
    >
      <Talk slug={work.slug} first={peek.talk} />
    </QuickView>
  );
}

function Talk({ slug, first }: { slug: string; first: boolean }) {
  const guest = useMe().data === null;
  const [asking, setAsking] = useState(false);
  // Comes after the text, so the place of the comments is known by now.
  useEffect(() => {
    if (first) toTalk('instant');
  }, [first]);
  return (
    <>
      <WorkDiscussion
        slug={slug}
        guest={guest}
        gate={() => {
          setAsking(true);
        }}
        quote={null}
        onClearQuote={() => undefined}
      />
      <JoinDialog
        why={asking ? 'долучитися до обговорення' : null}
        onClose={() => {
          setAsking(false);
        }}
      />
    </>
  );
}
