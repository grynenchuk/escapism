import { describe, expect, it } from 'vitest';

import { format, link } from '@/shared/components/FormatBar';

import { linkAddress, parse, plain, readLength, preview } from './rich';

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

  it('reads links with words of their own, inside marks too', () => {
    expect(parse('__[Karyssia](/authors/karyssia), з [**OWL**](https://t.me/a__b)__')).toEqual([
      {
        mark: 'italic',
        children: [
          { mark: 'link', href: '/authors/karyssia', children: ['Karyssia'] },
          ', з ',
          {
            mark: 'link',
            href: 'https://t.me/a__b',
            children: [{ mark: 'bold', children: ['OWL'] }],
          },
        ],
      },
    ]);
  });

  it('makes no link of anything but the web and pages of the site', () => {
    for (const address of [
      'javascript:alert(1)',
      '//evil.test',
      '/\\evil.test',
      'data:text/html,x',
    ]) {
      const nodes = parse(`[x](${address})`);
      expect(nodes.some((node) => typeof node !== 'string' && node.href !== undefined)).toBe(false);
    }
  });

  it('fits a typed address into the text', () => {
    expect(linkAddress(' example.com/a (b) ')).toBe('https://example.com/a%20%28b%29');
    expect(linkAddress('/authors/marta')).toBe('/authors/marta');
    for (const wrong of ['', 'javascript:alert(1)', 'javascript:1', '//evil.test', 'слово'])
      expect(linkAddress(wrong)).toBeNull();
    expect(link('до конкурсу', 3, 11, 'кон[курс]у', '/contests').value).toBe(
      'до [конкурсу](/contests)',
    );
  });

  it('shows the words of links alone in previews, cut ones too', () => {
    expect(plain('> [Конкурс](https://a.test) **тут**')).toBe('Конкурс тут\n');
    expect(plain('**Увага** і [Конкурс](https://a.te…')).toBe('Увага і Конкурс…');
    expect(plain('**Почалось щось дов…')).toBe('Почалось щось дов…');
    expect(readLength('а [б](https://дуже.довга/адреса)')).toBe(3);
    expect(plain('[Марія](@mariia) перемогла')).toBe('Марія перемогла');
  });

  it('adds bold to italic and takes either off again', () => {
    const italic = format('— Привіт?', 0, 9, 'italic');
    const both = format(italic.value, italic.start, italic.end, 'bold');
    expect(both.value).toBe('__**— Привіт?**__');
    expect(format(both.value, both.start, both.end, 'italic').value).toBe('**— Привіт?**');
    expect(format(both.value, both.start, both.end, 'bold').value).toBe('__— Привіт?__');
  });

  it('quotes several paragraphs as one', () => {
    const on = format('раз\n\nдва', 0, 8, 'quote');
    expect(on.value).toBe('> раз\n> \n> два');
    expect(parse(on.value)).toEqual([{ mark: 'quote', children: ['раз\n\nдва'] }]);
    expect(format(on.value, on.start, on.end, 'quote').value).toBe('раз\n\nдва');
  });
});

describe('preview', () => {
  it('keeps the marks and makes links plain words', () => {
    expect(preview('**Назва** і [далі](/works/a)')).toEqual([
      { mark: 'bold', children: ['Назва'] },
      ' і ',
      'далі',
    ]);
  });

  it('drops the signs of a cut excerpt and hides what a cut spoiler held', () => {
    expect(preview('Тут **почалося…')).toEqual(['Тут почалося…']);
    expect(preview('Вбивця — ||садівник, який…')).toEqual(['Вбивця — ▒▒▒']);
  });
});
