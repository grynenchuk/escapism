import type { Story } from '@/features/stories/api';
import { StoryFrame } from '@/features/stories/StoryFrame';

/** A thing for stories: a face, a background or a frame (features/stories). */
export interface StoryThing {
  part: 'font' | 'background' | 'frame';
  look: string;
}

/** A small story wearing the thing. */
export function StorySample({ value: { part, look } }: { value: StoryThing }) {
  return (
    <span
      className={`eco-preview st-sample is-${part === 'background' ? look : 'night'}`}
      aria-hidden="true"
    >
      {part === 'frame' ? <StoryFrame frame={look as Story['frame']} /> : null}
      <span className={part === 'font' ? `is-font-${look}` : 'is-font-verse'}>
        {part === 'font' ? 'Їжак і зорі' : 'Тиха ніч'}
      </span>
    </span>
  );
}
