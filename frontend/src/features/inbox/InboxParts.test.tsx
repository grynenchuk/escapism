import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { NOTES } from './inbox';
import { NotificationsPopover } from './InboxParts';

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
