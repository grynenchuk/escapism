import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { VoiceCard } from './VoiceCard';
import { VoiceMaker } from './VoiceMaker';

const VOICE = {
  id: 'v',
  url: '/api/v1/media/v',
  seconds: 65,
  wave: '0123456789'.repeat(4),
  caption: 'Зимове',
};

it('names who reads and moves the moon along the voice', () => {
  const { container } = render(<VoiceCard voice={VOICE} author="Леся" />);
  expect(screen.getByText('Зимове')).toBeVisible();
  expect(screen.getByText('читає Леся')).toBeVisible();
  expect(container.querySelectorAll('.is-heard')).toHaveLength(0);
  fireEvent.change(screen.getByRole('slider'), { target: { value: '32.5' } });
  expect(container.querySelectorAll('.is-heard')).toHaveLength(20);
  expect(screen.getByText('0:32')).toBeVisible();
});

it('says why a file does not fit, and lets one do without a voice', async () => {
  const close = vi.fn();
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <VoiceMaker voice={null} author="Леся" onChange={vi.fn()} onBusy={vi.fn()} onClose={close} />
    </QueryClientProvider>,
  );
  const input = container.querySelector('input');
  if (!input) throw new Error('no field');
  fireEvent.change(input, { target: { files: [new File(['x'], 'a.wav', { type: 'audio/wav' })] } });
  expect(await screen.findByRole('alert')).toHaveTextContent('MP3, M4A');
  fireEvent.click(screen.getByRole('button', { name: 'Без голосу' }));
  expect(close).toHaveBeenCalled();
});
