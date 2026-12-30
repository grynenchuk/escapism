import { expect, it } from 'vitest';

import { inLine, withoutPost } from './postLink';

const ID = '0b7f9b0e-4c1e-4a52-9a3f-6f0a7e2d1c11';

it('takes away only the address of the post on the card', () => {
  const other = 'https://escapism.example/authors/zyma';
  expect(withoutPost(`Глянь ${other}\nhttps://escapism.example/posts/${ID}`, `/posts/${ID}`)).toBe(
    `Глянь ${other}`,
  );
  const second = `https://escapism.example/posts/${ID.replace('0b', '1b')}`;
  expect(withoutPost(`https://escapism.example/posts/${ID} ${second}`, `/posts/${ID}`)).toBe(
    second,
  );
});

it('names a post in a line, even when its address is cut', () => {
  expect(inLine(`Глянь https://escapism.example/posts/${ID.slice(0, 9)}`)).toBe('Глянь ❧ допис');
  expect(inLine('https://escapism.example/works/zymovi-riadky')).toBe('❧ твір');
});
