import { expect, it } from 'vitest';

import { safePath } from './safePath';

it('keeps paths on this site', () => {
  expect(safePath('/account?welcome=1', '/')).toBe('/account?welcome=1');
});

it.each(['//evil.example', 'https://evil.example', '/\\evil.example', 'account', '', null])(
  'refuses %s',
  (value) => {
    expect(safePath(value, '/account')).toBe('/account');
  },
);
