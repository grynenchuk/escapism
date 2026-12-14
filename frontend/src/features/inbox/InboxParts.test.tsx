import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { CHATS, NOTES } from './inbox';
import { MessagesPopover, NotificationsPopover } from './InboxParts';

it('the notifications popup lists every notification, not only the first few', async () => {
  render(
    <MemoryRouter>
      <NotificationsPopover />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole('button', { name: /^Сповіщення/ }));
  const dialog = screen.getByRole('dialog', { name: 'Сповіщення' });
  const list = dialog.querySelector('.ib-pop-list');
  expect(list?.children).toHaveLength(NOTES.length);
  const last = NOTES.at(-1);
  expect(last).toBeDefined();
  expect(within(dialog).getByText(last?.who ?? '')).toBeInTheDocument();
});

it('the messages popup is a sheet on the page body, so the tab bar cannot cover its end', async () => {
  render(
    <MemoryRouter>
      <MessagesPopover />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole('button', { name: /^Повідомлення/ }));
  const dialog = screen.getByRole('dialog', { name: 'Повідомлення' });
  expect(dialog.parentElement).toBe(document.body);
  expect(dialog.querySelector('.ib-pop-list')?.children).toHaveLength(CHATS.length);
  expect(within(dialog).getByRole('link', { name: 'Усі повідомлення' })).toBeInTheDocument();
});
