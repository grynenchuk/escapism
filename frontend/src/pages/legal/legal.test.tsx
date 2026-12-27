import { readFileSync } from 'node:fs';

import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import legal from '@/shared/content/legal.json';

import { DeleteAccountPage, PrivacyPage, TermsPage } from './LegalPage';

it.each([
  [PrivacyPage, 'Політика конфіденційності'],
  [TermsPage, 'Умови користування'],
  [DeleteAccountPage, 'Видалення акаунта й даних'],
])('shows a legal page with its links', (Page, title) => {
  const { container } = render(
    <MemoryRouter>
      <Page />
    </MemoryRouter>,
  );
  expect(screen.getByRole('heading', { level: 1, name: title })).toBeVisible();
  expect(screen.getAllByRole('link', { name: 'emmyepisode3@gmail.com' })[0]).toHaveAttribute(
    'href',
    expect.stringMatching(/^mailto:/),
  );
  expect(container.textContent).not.toContain('](');
});

it('says the same as the page the server makes', () => {
  const server = readFileSync('../backend/app/modules/seo/legal.json', 'utf8');
  expect(legal).toEqual(JSON.parse(server));
});
