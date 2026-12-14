import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';

import { FollowButton } from './FollowButton';

const renderButton = (node: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);

it('shows the follow state of the author', () => {
  renderButton(<FollowButton slug="marta" following={false} />);
  expect(screen.getByRole('button', { name: 'Стежити' })).toHaveAttribute('aria-pressed', 'false');
});

it('a visitor is sent to the guest handler instead of following', async () => {
  const onGuest = vi.fn();
  renderButton(<FollowButton slug="marta" following={false} onGuest={onGuest} />);
  await userEvent.click(screen.getByRole('button', { name: 'Стежити' }));
  expect(onGuest).toHaveBeenCalledOnce();
});
