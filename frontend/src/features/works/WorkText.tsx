import type { ComponentProps } from 'react';

import type { components } from '@/shared/api/schema';
import { RichText } from '@/shared/components/RichText';

import { alignClass } from './align';
import { WorkFrame } from './WorkFrame';

type Text = Pick<components['schemas']['WorkPage'], 'body' | 'frame' | 'align' | 'line_align'>;

/**
 * The text of a work or a chapter as its author set it: the frame, the place of the block and of its
 * lines. Every place that shows a whole text uses it, so that none of them forgets a part of the setting.
 */
export function WorkText({
  text,
  verse,
  className,
  ...rest
}: {
  text: Text;
  /** A poem stands as one block in the middle, unless its author placed it. */
  verse: boolean;
  className: string;
} & Omit<ComponentProps<'article'>, 'children'>) {
  const classes = [
    className,
    verse ? 'is-verse' : '',
    /^\s/.test(text.body) ? 'is-indented' : '',
    alignClass(text.align, text.line_align),
  ];
  return (
    <article className={classes.filter(Boolean).join(' ')} {...rest}>
      <WorkFrame frame={text.frame}>
        <div className="wk-lines">
          <RichText text={text.body} compact />
        </div>
      </WorkFrame>
    </article>
  );
}
