import { describe, expect, it } from 'vitest';

import { placeOrnament, splitOrnaments, withoutOrnaments } from './ornaments';
import { parse, plain } from './rich';

const ids = (text: string) =>
  splitOrnaments(text).map((part) => (typeof part === 'string' ? part : part.id));

describe('ornaments', () => {
  it('reads «***» as people already type it, spaced or not', () => {
    expect(ids('раз\n***\nдва')).toEqual(['раз\n', 'stars', 'два']);
    expect(ids('раз\n  * * *  \r\nдва')).toEqual(['раз\n', 'stars', 'два']);
    expect(ids('~ ❧ ~')).toEqual(['vine']);
  });

  it('leaves signs that stand among words', () => {
    expect(ids('зірки *** тут')).toEqual(['зірки *** тут']);
  });

  it('does not take two lines of stars for bold', () => {
    expect(parse('***\nвірш\n***').map((node) => typeof node === 'string' || node.mark)).toEqual([
      'ornament',
      true,
      'ornament',
    ]);
  });

  it('keeps the sign in a preview and drops it from a count', () => {
    expect(plain('раз\n⁂\nдва')).toBe('раз\n⁂\nдва');
    expect(withoutOrnaments('раз\n~ ❧ ~\nдва')).toBe('раз\nдва');
  });

  it('stands on its own line, keeping the indent of what follows', () => {
    expect(placeOrnament('раз\n\n  два', 3, 3, '❦').value).toBe('раз\n\n❦\n\n  два');
    expect(placeOrnament('', 0, 0, '❦')).toEqual({ value: '❦\n\n', start: 3, end: 3 });
  });
});
