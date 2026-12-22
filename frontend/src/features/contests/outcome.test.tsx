import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { type Outcome, OutcomeCard } from './OutcomeCard';

const author = (slug: string, alias: string) => ({ slug, alias, appearance: {} });

const outcome = {
  slug: 'osin',
  title: 'Осінь',
  judging: 'jury',
  participants: 2,
  works: 3,
  ballots_count: 0,
  judges: [author('ihor', 'Ігор')],
  winners: [
    { place: 1, award: '1 місце', work: 'Листопад', author: author('ada', 'Ада'), points: 90 },
  ],
} as unknown as Outcome;

test('tells who won, with what, and who judged', () => {
  render(
    <MemoryRouter>
      <OutcomeCard outcome={outcome} />
    </MemoryRouter>,
  );
  const place = screen.getByRole('listitem');
  for (const told of ['1 місце', '«Листопад»', 'Ада', '90 зі 100'])
    expect(place).toHaveTextContent(told);
  expect(screen.getByRole('link', { name: 'Ада' })).toHaveAttribute('href', '/authors/ada');
  expect(screen.getByRole('link', { name: 'Ігор' })).toHaveAttribute('href', '/authors/ihor');
  expect(screen.getByText('2 учасники · 3 твори')).toBeInTheDocument();
});
