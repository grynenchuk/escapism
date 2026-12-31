import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import type { useStoryThings } from '@/features/stories/things';

import { FramePicker } from './FramePicker';
import type { Frame } from './WorkFrame';

const ITEM = { id: 'i1', slug: 'story-frame-gold', name: 'Рамка «Золото»', price: 200 };

function Picker({ owned }: { owned: boolean }) {
  const [frame, setFrame] = useState<Frame>('');
  const things = {
    find: (_: string, look: string) => (look === 'gold' ? { ...ITEM, owned } : undefined),
  } as unknown as ReturnType<typeof useStoryThings>;
  return (
    <FramePicker
      align=""
      onAlign={() => undefined}
      lines=""
      onLines={() => undefined}
      frame={frame}
      kept=""
      text="Іде сніг"
      things={things}
      onPick={setFrame}
    />
  );
}

function show(owned: boolean) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
    Promise.resolve(Response.json({ balance: 500 })),
  );
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <Picker owned={owned} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('tries a frame on the text itself and offers to buy what is not bought', async () => {
  const user = userEvent.setup();
  const { container } = show(false);
  expect(screen.getByText('Іде сніг')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Книжкова' }));
  expect(container.querySelector('.wk-framed.is-double')).toHaveTextContent('Іде сніг');
  expect(screen.queryByText(/приміряння/)).toBeNull();

  await user.click(screen.getByRole('button', { name: /Золото/ }));
  expect(container.querySelector('.wk-framed.is-gold')).toHaveTextContent('Іде сніг');
  expect(screen.getByRole('button', { name: /Відкрити за 200/ })).toBeEnabled();
});

it('asks nothing for a frame already bought', async () => {
  show(true);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Золото' }));
  expect(screen.queryByText(/приміряння/)).toBeNull();
});
