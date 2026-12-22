import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DateTimeField } from './DateTimeField';

describe('DateTimeField', () => {
  it('passes the picked date and time on only with «ОК»', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DateTimeField label="Кінець прийому" value="2027-01-05T18:30" onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Кінець прийому: 05.01.2027, 18:30' }));
    await user.click(screen.getByRole('button', { name: '12 січня' }));
    await user.selectOptions(screen.getByLabelText('Година'), '09');
    expect(onChange).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'ОК' }));
    expect(onChange).toHaveBeenCalledWith({ target: { value: '2027-01-12T09:30' } });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('changes nothing when closed with Escape', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DateTimeField label="Початок" value="" onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Початок: не обрано' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
