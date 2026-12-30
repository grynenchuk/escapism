import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import type { components } from '@/shared/api/schema';

import { WorkVoice } from './WorkVoice';

const VOICE = {
  id: 'v',
  url: '/api/v1/media/v',
  seconds: 65,
  wave: '0123456789'.repeat(4),
  caption: '',
};

const sent: string[] = [];
function open(voice: typeof VOICE | null) {
  sent.length = 0;
  vi.stubGlobal('fetch', async (request: Request) => {
    const path = new URL(request.url).pathname;
    sent.push(`${request.method} ${path} ${await request.text()}`.trim());
    return Response.json({ id: 'w', slug: 'w', voice: null });
  });
  const work = { id: 'w', slug: 'w', voice } as components['schemas']['WorkDraft'];
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <WorkVoice work={work} author="Леся" onBusy={vi.fn()} />
    </QueryClientProvider>,
  );
}
afterEach(() => {
  vi.unstubAllGlobals();
});

it('offers a voice to a work that has none', () => {
  open(null);
  fireEvent.click(screen.getByRole('button', { name: 'Додати голос' }));
  expect(screen.getByText('Взяти з файлу')).toBeVisible();
  expect(sent).toEqual([]);
});

it('keeps the last name of a recording when the page is left at once', async () => {
  const { unmount } = open(VOICE);
  const name = screen.getByRole('textbox', { name: 'Назва запису' });
  fireEvent.change(name, { target: { value: 'Зи' } });
  fireEvent.change(name, { target: { value: 'Зима' } });
  unmount();
  await waitFor(() => {
    expect(sent).toHaveLength(1);
  });
  expect(sent[0]).toContain('PUT /api/v1/manage/works/w/voice');
  expect(sent[0]).toContain('"caption":"Зима"');
});

it('takes the voice away', async () => {
  open(VOICE);
  fireEvent.click(screen.getByRole('button', { name: 'Прибрати голос' }));
  await waitFor(() => {
    expect(sent).toContain('DELETE /api/v1/manage/works/w/voice');
  });
  expect(screen.getByRole('button', { name: 'Додати голос' })).toBeVisible();
});
