import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { RichText } from '@/shared/components/RichText';

import { MentionList, useMentions } from './mentions';

describe('RichText mentions', () => {
  it('turns @address into a link to the author, but not an e-mail or code', () => {
    render(
      <MemoryRouter>
        <p>
          <RichText mentions text="Привіт, @marta! Пиши на a@b.com або `@code`" />
        </p>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: '@marta' })).toHaveAttribute('href', '/authors/marta');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('leaves @ alone where mentions are not asked for', () => {
    render(
      <MemoryRouter>
        <p>
          <RichText text="Лист до @marta" />
        </p>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link')).toBeNull();
  });
});

function Field({ onWrite }: { onWrite: (text: string) => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState('');
  const write = (next: string) => {
    setValue(next);
    onWrite(next);
  };
  const mentions = useMentions({ field, value, write, community: 'verse' });
  return (
    <>
      <MentionList mentions={mentions} />
      <textarea
        aria-label="Поле"
        ref={field}
        value={value}
        onChange={(event) => {
          write(event.target.value);
          mentions.track(event.target);
        }}
        onSelect={(event) => {
          mentions.track(event.currentTarget);
        }}
        onKeyDown={(event) => {
          mentions.onKeyDown(event);
        }}
      />
    </>
  );
}

describe('useMentions', () => {
  it('suggests members after an @ and puts the chosen address into the text', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify([{ alias: 'Марта', slug: 'marta', appearance: {} }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    const written = vi.fn();
    render(
      <QueryClientProvider client={createQueryClient()}>
        <Field onWrite={written} />
      </QueryClientProvider>,
    );
    await userEvent.type(screen.getByLabelText('Поле'), 'Дякую, @ма');
    const option = await screen.findByRole('option', { name: /Марта/ });
    expect(String((fetched.mock.calls[0]?.[0] as Request).url)).toContain(
      '/communities/verse/topics/mentionable',
    );
    await userEvent.keyboard('{Enter}');
    expect(option).toBeDefined();
    await waitFor(() => {
      expect(written).toHaveBeenLastCalledWith('Дякую, @marta ');
    });
    fetched.mockRestore();
  });
});
