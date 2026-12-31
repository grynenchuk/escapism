import { readFileSync } from 'node:fs';

import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import page from '@/shared/content/publish.json';
import { workTitle } from '@/shared/seo/titles';

import { PublishPage } from './PublishPage';

it('tells a visitor how to publish and where to begin', () => {
  const { container } = render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <PublishPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(screen.getByRole('heading', { level: 1, name: page.title })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Зареєструватися й опублікувати' })).toHaveAttribute(
    'href',
    '/register',
  );
  expect(container.textContent).not.toContain('](');
});

it('says the same as the page the server makes', () => {
  const server = readFileSync('../backend/app/modules/seo/publish.json', 'utf8');
  expect(page).toEqual(JSON.parse(server));
});

it('names the kind of a work only when its rubric tells it', () => {
  const author = { alias: 'Леся' };
  const rubric = { id: 'x', slug: 'x', label: 'x', parent_id: 'poetry', work_count: 0 };
  expect(workTitle({ title: 'Сніг', format: 'post', category: rubric, author })).toBe(
    'Сніг — вірш, Леся — Escapism',
  );
  expect(workTitle({ title: 'Сніг', format: 'post', category: null, author })).toBe(
    'Сніг — Леся — Escapism',
  );
});
