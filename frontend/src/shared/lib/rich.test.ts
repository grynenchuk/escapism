import { describe, expect, it } from 'vitest';

import { format } from '@/shared/components/FormatBar';

import { parse, plain } from './rich';

describe('marked text', () => {
  it('reads every mark, nested too', () => {
    expect(parse('**a __b__** ||c||')).toEqual([
      { mark: 'bold', children: ['a ', { mark: 'italic', children: ['b'] }] },
      ' ',
      { mark: 'spoiler', children: ['c'] },
    ]);
  });

  it('leaves what only looks like a mark', () => {
    for (const text of ['C++ та C++', '2 ** 3 ** 4', 'a || b', '>.<']) {
      expect(parse(text)).toEqual([text]);
    }
  });

  it('finds web addresses and leaves the punctuation around them out', () => {
    expect(parse('дивись https://a.com/x__y__z. Або (www.b.ua)')).toEqual([
      'дивись ',
      { mark: 'link', children: ['https://a.com/x__y__z'] },
      '. Або (',
      { mark: 'link', children: ['www.b.ua'] },
      ')',
    ]);
    expect(parse('**https://a.com**')).toEqual([
      { mark: 'bold', children: [{ mark: 'link', children: ['https://a.com'] }] },
    ]);
  });

  it('gathers quoted lines', () => {
    expect(parse('> раз\n> два\nтри')).toEqual([{ mark: 'quote', children: ['раз\nдва'] }, 'три']);
  });

  it('keeps spoilers hidden in previews, cut ones too', () => {
    expect(plain('**Увага:** ||усі живі||')).toBe('Увага: ▒▒▒');
    expect(plain('фінал ||усі жи…')).toBe('фінал ▒▒▒');
  });

  it('puts a mark around the words and takes it off again', () => {
    const on = format('це слово тут', 3, 9, 'bold');
    expect(on.value).toBe('це **слово** тут');
    expect(format(on.value, on.start, on.end, 'bold').value).toBe('це слово тут');
  });
});
