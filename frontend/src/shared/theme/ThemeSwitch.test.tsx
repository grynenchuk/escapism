import { readFileSync } from 'node:fs';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { ThemeSwitch } from './ThemeSwitch';

const root = document.documentElement;

/** What index.html does before the application starts. */
function startPage() {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- our own file
  new Function(readFileSync('public/theme.js', 'utf8'))();
}

it('follows the system until a theme is chosen', () => {
  render(<ThemeSwitch />);
  expect(screen.getByRole('radio', { name: 'Як у системі' })).toBeChecked();
  expect(root.dataset['theme']).toBeUndefined();
});

it('remembers the choice for the next visit', async () => {
  const { unmount } = render(<ThemeSwitch />);
  await userEvent.click(screen.getByRole('radio', { name: 'Темна тема' }));
  expect(root.dataset['theme']).toBe('dark');

  unmount();
  delete root.dataset['theme'];
  startPage();
  render(<ThemeSwitch />);
  expect(screen.getByRole('radio', { name: 'Темна тема' })).toBeChecked();
});

it('returns to the system theme', async () => {
  localStorage.setItem('escapism-theme', 'light');
  startPage();
  render(<ThemeSwitch />);
  await userEvent.click(screen.getByRole('radio', { name: 'Як у системі' }));
  expect(root.dataset['theme']).toBeUndefined();
  expect(localStorage.getItem('escapism-theme')).toBeNull();
});
