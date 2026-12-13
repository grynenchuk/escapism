import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { EXCERPTS, MOODS } from './home/LiveSheet';
import { HomePage } from './HomePage';

function open() {
  // Nobody is signed in, and the server is not asked.
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>,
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

it('answers a chosen mood with a text for that mood, and only such texts', async () => {
  open();
  const sheet = screen.getByRole('region', { name: 'Живий аркуш' });
  const moods = within(screen.getByRole('group', { name: 'Мені зараз хочеться' }));
  const sad = MOODS.find((mood) => mood.id === 'sad')?.label ?? '';

  await userEvent.click(moods.getByRole('button', { name: sad }));
  expect(moods.getByRole('button', { name: sad })).toHaveAttribute('aria-pressed', 'true');
  const sadTexts = EXCERPTS.filter((excerpt) => excerpt.mood === 'sad');
  expect(sheet).toHaveTextContent(flat(sadTexts[0]?.text ?? ''), { normalizeWhitespace: true });

  // With one text for the mood, moving on stays within it.
  await userEvent.click(screen.getByRole('button', { name: 'Наступний уривок' }));
  expect(sheet).toHaveTextContent(flat(sadTexts[0]?.text ?? ''), { normalizeWhitespace: true });

  await userEvent.click(moods.getByRole('button', { name: 'будь-чого' }));
  expect(sheet).toHaveTextContent(flat(EXCERPTS[0]?.text ?? ''), { normalizeWhitespace: true });
});

it('has a text for every mood it offers', () => {
  for (const mood of MOODS) {
    expect(EXCERPTS.some((excerpt) => excerpt.mood === mood.id)).toBe(true);
  }
});

it('offers both ways in right on the first screen', () => {
  open();
  expect(screen.getByRole('link', { name: 'Зареєструватися' })).toHaveAttribute(
    'href',
    '/register',
  );
  expect(screen.getByRole('link', { name: 'Увійти' })).toHaveAttribute('href', '/sign-in');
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
