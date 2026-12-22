import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';

import { PopupHost } from './PopupHost';
import { askConfirm, askText, showMessage } from './popups';

function open() {
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <>
            <button type="button">Звідси</button>
            <PopupHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  const opener = screen.getByRole('button', { name: 'Звідси' });
  opener.focus();
  return { router, opener };
}

/** Asks outside a click, as an effect or a finished request would. */
function later<T>(ask: () => Promise<T>): Promise<T> {
  let answer!: Promise<T>;
  act(() => {
    answer = ask();
  });
  return answer;
}

describe('popups', () => {
  it('answers yes or no and gives the focus back', async () => {
    const { opener } = open();
    const yes = later(() => askConfirm({ title: 'Продовжити?' }));
    expect(screen.getByRole('button', { name: 'Гаразд' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Гаразд' }));
    expect(await yes).toBe(true);
    expect(opener).toHaveFocus();

    const no = later(() => askConfirm({ title: 'Ще раз?' }));
    await userEvent.click(screen.getByRole('button', { name: 'Скасувати' }));
    expect(await no).toBe(false);
  });

  it('starts a dangerous question on the safe answer, and Escape refuses it', async () => {
    open();
    const answer = later(() =>
      askConfirm({ title: 'Видалити?', message: 'Назавжди.', danger: true }),
    );
    expect(screen.getByRole('alertdialog', { name: 'Видалити?' })).toHaveAccessibleDescription(
      'Назавжди.',
    );
    expect(screen.getByRole('button', { name: 'Скасувати' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(await answer).toBe(false);
  });

  it('keeps Tab inside the window', async () => {
    open();
    void later(() => askConfirm({ title: 'Продовжити?' }));
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Скасувати' })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Гаразд' })).toHaveFocus();
  });

  it('shows one window at a time, in the order asked', async () => {
    const { opener } = open();
    const first = later(() => showMessage({ title: 'Перше' }));
    const second = later(() => showMessage({ title: 'Друге' }));
    expect(screen.queryByText('Друге')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Зрозуміло' }));
    await first;
    await userEvent.click(screen.getByRole('button', { name: 'Зрозуміло' }));
    await second;
    expect(opener).toHaveFocus();
  });

  it('returns the typed line, and refuses an empty one when required', async () => {
    open();
    const answer = later(() => askText({ title: 'Назва теки', label: 'Назва', required: true }));
    expect(screen.getByRole('button', { name: 'Гаразд' })).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'Назва' }), 'Вірші{Enter}');
    expect(await answer).toBe('Вірші');

    const dismissed = later(() => askText({ title: 'Ще одна', label: 'Назва' }));
    await userEvent.keyboard('{Escape}');
    expect(await dismissed).toBeNull();
  });

  it('refuses whatever is waiting when the page changes', async () => {
    const { router } = open();
    const first = later(() => askConfirm({ title: 'Видалити?' }));
    const second = later(() => askConfirm({ title: 'І це?' }));
    await act(() => router.navigate('/elsewhere'));
    expect(await first).toBe(false);
    expect(await second).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('takes the window away when the caller aborts', async () => {
    open();
    const asking = new AbortController();
    const answer = later(() => askConfirm({ title: 'Продовжити?', signal: asking.signal }));
    act(() => {
      asking.abort();
    });
    expect(await answer).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
