import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { EXCERPTS } from './home/LiveSheet';
import { HomePage } from './HomePage';

function open() {
  render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  );
}

it('reads the whole title as one heading, despite the animated words', () => {
  open();
  expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(
    'Час виходити з буденності',
  );
});

// With reduced motion nothing is written letter by letter, and nothing changes by itself.
beforeEach(() => {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query.includes('reduce'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as MediaQueryList,
  );
});

it('shows a whole excerpt with its author and lets the reader move on', async () => {
  open();
  const [first, second] = EXCERPTS;
  const sheet = screen.getByRole('region', { name: 'Живий аркуш' });
  expect(sheet).toHaveTextContent(first?.author ?? '');
  expect(sheet).toHaveTextContent(flat(first?.text ?? ''), { normalizeWhitespace: true });
  expect(screen.queryByRole('button', { name: 'Пауза' })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Наступний уривок' }));
  expect(sheet).toHaveTextContent(second?.author ?? '');
  expect(sheet).toHaveTextContent(flat(second?.text ?? ''), { normalizeWhitespace: true });
});

it('says honestly where the works live for now', () => {
  open();
  for (const link of screen.getAllByRole('link', { name: /escapism/i })) {
    expect(link).toHaveAttribute('href', 'https://escapism.top');
  }
});

function flat(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
