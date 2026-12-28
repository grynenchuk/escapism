import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

import { DESIGNS } from './api';
import { BadgeMark } from './Badge';
import { BADGE_ART } from './badgeArt';
import { BADGE_EMBLEMS } from './badgeEmblems';
import { UserBadge } from './Cosmetics';
import { Emblem } from './Emblem';
import { EMBLEMS } from './emblems';
import { CUT_ICONS } from './icons';

test('every glyph the server allows has an emblem, so no emoji is ever shown', () => {
  const designs = readFileSync('../backend/app/modules/shop/designs.py', 'utf8');
  const list = /Glyph = Literal\[([\s\S]*?)\]/.exec(designs)?.[1] ?? '';
  const glyphs = [...list.matchAll(/"(.+?)"/g)].map((match) => match[1]);
  expect(glyphs.length).toBeGreaterThan(20);
  expect(glyphs.filter((glyph) => !EMBLEMS[glyph ?? ''])).toEqual([]);
  expect(Object.values(CUT_ICONS).filter((glyph) => !EMBLEMS[glyph])).toEqual([]);
});

test('an emblem is drawn, not written', () => {
  const { container } = render(<Emblem glyph="🦊" colours={['#ff512f', '#f09819']} premium />);
  expect(container.querySelector('svg')).not.toBeNull();
  expect(container.textContent).toBe('');
});

test('every badge of the first shop has a picture', () => {
  const rows = ['0063_old_badges', '0066_all_old_badges'].flatMap((name) => [
    ...readFileSync(`../backend/migrations/versions/${name}.py`, 'utf8').matchAll(
      /^ {4}\((\d+), ".+?", "(\w+)", "\w+", /gm,
    ),
  ]);
  expect(rows).toHaveLength(99);
  // Numbers from 100 to 131 have their old faces.
  const drawn = rows.filter((row) => Number(row[1]) < 100 || Number(row[1]) >= 200);
  expect(drawn).toHaveLength(67);
  expect(
    drawn.filter(
      ([, number, icon = '']) =>
        !BADGE_ART[Number(number)] && !BADGE_EMBLEMS[icon] && !CUT_ICONS[icon],
    ),
  ).toEqual([]);
});

test('a badge says its name and draws its figure', () => {
  const value = {
    icon: 'rabbit',
    shape: 'circle',
    colours: ['#f2ece8', '#94807a'],
    finish: 'metal',
  };
  render(
    <BadgeMark
      design={{ slug: 'old-badge-36', category: 'badge', name: 'Кролик', value, preview_url: null }}
    />,
  );
  const badge = screen.getByRole('img', { name: 'Значок «Кролик»' });
  expect(badge.querySelectorAll('svg path').length).toBeGreaterThan(1);
});

test('the badge and the crown stay together after a name', () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const value = {
    icon: 'crown',
    shape: 'shield',
    colours: ['#ffd76a', '#a8690f'],
    finish: 'metal',
  };
  client.setQueryData(DESIGNS, [
    { slug: 'vip', category: 'badge', name: 'VIP', value, preview_url: null },
  ]);
  const show = (appearance: Record<string, string>) => (
    <QueryClientProvider client={client}>
      <UserBadge appearance={appearance} />
    </QueryClientProvider>
  );
  const { container, rerender } = render(show({ badge: 'vip', premium: 'yes' }));
  const badge = screen.getByRole('img', { name: 'Значок «VIP»' });
  expect(screen.getByRole('img', { name: 'Преміум' }).parentElement).toBe(badge.parentElement);
  rerender(show({}));
  expect(container).toBeEmptyDOMElement();
});
