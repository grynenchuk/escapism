import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { Button } from './Button';
import { Notice } from './Notice';
import { TextField } from './TextField';

it('a busy button keeps its name and ignores further presses', async () => {
  const press = vi.fn();
  render(
    <Button busy onClick={press}>
      Зберегти
    </Button>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Зберегти' }));
  expect(press).not.toHaveBeenCalled();
});

it('a button does not submit a form unless asked to', () => {
  render(<Button>Скасувати</Button>);
  expect(screen.getByRole('button')).toHaveAttribute('type', 'button');
});

it('a field announces its hint and its error', () => {
  render(<TextField label="Назва" hint="До 200 знаків." error="Заповни це поле." />);
  const field = screen.getByRole('textbox', { name: 'Назва' });
  expect(field).toBeInvalid();
  expect(field).toHaveAccessibleDescription('До 200 знаків. Заповни це поле.');
});

it('only errors interrupt a screen reader', () => {
  render(
    <>
      <Notice title="Збережено" tone="success" />
      <Notice title="Не збережено" tone="error" />
    </>,
  );
  expect(screen.getByRole('status')).toHaveTextContent('Збережено');
  expect(screen.getByRole('alert')).toHaveTextContent('Не збережено');
});
