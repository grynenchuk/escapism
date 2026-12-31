import './work-frame.css';

import type { ReactNode } from 'react';

import { StoryFrame } from '@/features/stories/StoryFrame';
import type { components } from '@/shared/api/schema';

export type Frame = components['schemas']['WorkDraft']['frame'];

/** The frames anyone may use; the others are those of the stories, from the shop. */
export const FREE_FRAMES = [
  ['line', 'Лінія'],
  ['double', 'Книжкова'],
  ['angle', 'Кутики'],
] as const;

/** A text with a frame around the whole of it, however long. Without one, the text alone. */
export function WorkFrame({ frame, children }: { frame: Frame; children: ReactNode }) {
  if (!frame) return children;
  return (
    <div className={`wk-framed is-${frame}`}>
      {children}
      {/* After the text, so that the first letter of the work stays the first. */}
      {frame === 'line' || frame === 'double' || frame === 'angle' ? (
        <span className="wk-frame" aria-hidden="true" />
      ) : (
        <StoryFrame frame={frame} />
      )}
    </div>
  );
}
