import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { RichFieldElement } from '@/shared/components/RichField';

import { ChatComposer } from './ChatComposer';
import { MessageItem } from './MessageItem';

const composer = (onSendFile?: Parameters<typeof ChatComposer>[0]['onSendFile']) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatComposer
        field={createRef<RichFieldElement>()}
        answering={undefined}
        onStopAnswering={vi.fn()}
        editing={null}
        onStopEditing={vi.fn()}
        onSave={vi.fn()}
        onEditLast={vi.fn()}
        busy={false}
        onSend={vi.fn()}
        {...(onSendFile ? { onSendFile } : {})}
      />
    </QueryClientProvider>,
  );

const actions = { edit: vi.fn(), react: vi.fn(), remove: vi.fn(), busy: false };

describe('files in messages', () => {
  it('sends a chosen picture with the words from the field', async () => {
    const send = vi.fn();
    composer(send);
    const file = new File(['png'], 'a.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('msg-file'), { target: { files: [file] } });
    expect(await screen.findByAltText('Вибране фото')).toBeVisible();
    const field = screen.getByRole('textbox');
    field.textContent = 'Дивись';
    fireEvent.input(field);
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати' }));
    expect(send).toHaveBeenCalledWith(
      file,
      'Дивись',
      { preview: expect.stringMatching(/^data:/) as string },
      expect.any(Function),
    );
  });

  it('says when the microphone cannot be used', async () => {
    composer(vi.fn());
    fireEvent.click(screen.getByRole('button', { name: 'Записати голосове повідомлення' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('записати голос');
    });
  });

  it('offers neither where files cannot be sent', () => {
    composer();
    expect(screen.queryByRole('button', { name: 'Додати фото' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Записати голосове повідомлення' })).toBeNull();
  });

  it('shows a picture inline and a voice message with a player', () => {
    render(
      <>
        <MessageItem
          onHide={vi.fn()}
          message={{
            id: '1',
            body: '',
            mine: true,
            attachment: { kind: 'image', url: '/api/v1/media/p', width: 40, height: 30 },
          }}
          actions={actions}
          onReply={vi.fn()}
          onEdit={vi.fn()}
        />
        <MessageItem
          onHide={vi.fn()}
          message={{
            id: '2',
            body: '',
            mine: false,
            attachment: { kind: 'audio', url: '/api/v1/media/v', seconds: 65 },
          }}
          actions={actions}
          onReply={vi.fn()}
          onEdit={vi.fn()}
        />
      </>,
    );
    expect(screen.getByAltText('Фото')).toHaveAttribute('src', '/api/v1/media/p');
    expect(screen.getByRole('button', { name: 'Слухати' })).toBeVisible();
    expect(screen.getByText('1:05')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Відкрити фото' }));
    expect(screen.getByRole('dialog', { name: 'Фото' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Закрити' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
