import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';

import { withoutHidden } from './hidden';
import { MessageShell } from './MessageShell';

afterEach(() => {
  localStorage.clear();
});

it("offers to remove another person's message from one's own view only", async () => {
  const onHide = vi.fn();
  const onRemove = vi.fn();
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MessageShell
        id="m1"
        text="Привіт"
        chosen={[]}
        canEdit={false}
        canDelete={false}
        tabbable
        onReact={vi.fn()}
        onReply={vi.fn()}
        onEdit={vi.fn()}
        onRemove={onRemove}
        onHide={onHide}
      >
        <p>Привіт</p>
      </MessageShell>
    </QueryClientProvider>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Дії з повідомленням' }));
  await userEvent.click(screen.getByRole('button', { name: /Видалити/ }));
  expect(screen.queryByRole('button', { name: 'Для всіх' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Тільки в мене' }));
  expect(onHide).toHaveBeenCalledOnce();
  expect(onRemove).not.toHaveBeenCalled();
});

it('leaves out a removed message and the quotes of it', () => {
  const thread = [{ id: 'a' }, { id: 'b', reply_to: { id: 'a' } }];
  expect(withoutHidden(thread, new Set(['a']))).toEqual([{ id: 'b', reply_to: null }]);
});
