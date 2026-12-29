import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState } from 'react';
import { describe, expect, it } from 'vitest';

import { FormatBar } from '@/shared/components/FormatBar';
import { RichField, type RichFieldElement } from '@/shared/components/RichField';
import { decode, encode } from '@/shared/lib/richDoc';

describe('richDoc', () => {
  it.each([
    '',
    'просто слова',
    '**жирний** і __курсив__',
    '**__обидва__** та ++під++ ~~закр~~ `a ** b` ||таємне||',
    'перший\n> цитата **жирна**\n> \n> далі\nпісля',
    'дивись [**тут**](https://a.test/x) і https://a.test/y__z',
    '**два\nрядки**\n\n* * *\n\n~ ❧ ~',
  ])('keeps %j as it was', (value) => {
    const { lines, at } = decode(value);
    const written = encode(lines);
    expect(written.value).toBe(value);
    expect(written.at).toEqual(at);
  });
});

function Probe({ start, onValue }: { start: string; onValue: (value: string) => void }) {
  const [value, setValue] = useState(start);
  const [field] = useState(() => createRef<RichFieldElement>());
  const write = (next: string) => {
    setValue(next);
    onValue(next);
  };
  return (
    <>
      <FormatBar field={field} onChange={write} />
      <RichField field={field} aria-label="Поле" value={value} onChange={write} />
    </>
  );
}

function pick(node: Node, from: number, to: number) {
  window.getSelection()?.setBaseAndExtent(node, from, node, to);
  fireEvent(document, new Event('selectionchange'));
}

describe('RichField', () => {
  it('shows marks without their signs', () => {
    render(<Probe start="**жирний** текст" onValue={() => undefined} />);
    const field = screen.getByRole('textbox', { name: 'Поле' });
    expect(field.textContent).toBe('жирний текст');
    expect(field.querySelector('[data-marks="bold"]')?.textContent).toBe('жирний');
  });

  it('has the bar only while words are selected, and marks them', async () => {
    let value = '';
    render(<Probe start="одне два" onValue={(next) => (value = next)} />);
    const field = screen.getByRole('textbox', { name: 'Поле' });
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    field.focus();
    pick(field.querySelector('div')?.firstChild as Node, 5, 8);
    await userEvent.click(screen.getByRole('button', { name: 'Жирний' }));
    expect(value).toBe('одне **два**');
    expect(screen.getByRole('button', { name: 'Жирний' })).toHaveAttribute('aria-pressed', 'true');
    expect(field.textContent).toBe('одне два');
    await userEvent.click(screen.getByRole('button', { name: 'Жирний' }));
    expect(value).toBe('одне два');
  });

  it('marks the words even if the phone drops the selection at the touch of a button', () => {
    let value = '';
    render(<Probe start="одне два" onValue={(next) => (value = next)} />);
    const field = screen.getByRole('textbox', { name: 'Поле' });
    const words = () => field.querySelector('div')?.firstChild as Node;
    field.focus();
    pick(words(), 5, 8);
    const button = screen.getByRole('button', { name: 'Спойлер' });
    fireEvent.pointerDown(button);
    pick(words(), 8, 8);
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    expect(value).toBe('одне ||два||');
  });

  it('takes a style off the words under the pointer', async () => {
    let value = '';
    render(<Probe start="раз **__два три__** чотири" onValue={(next) => (value = next)} />);
    const field = screen.getByRole('textbox', { name: 'Поле' });
    await userEvent.hover(field.querySelector('[data-marks]') as Element);
    await userEvent.click(await screen.findByRole('button', { name: 'Прибрати жирний' }));
    expect(value).toBe('раз __два три__ чотири');
    await userEvent.hover(field.querySelector('[data-marks]') as Element);
    await userEvent.click(await screen.findByRole('button', { name: 'Прибрати курсив' }));
    expect(value).toBe('раз два три чотири');
  });

  it('keeps typed words', async () => {
    let value = '';
    render(<Probe start="" onValue={(next) => (value = next)} />);
    const field = screen.getByRole('textbox', { name: 'Поле' });
    await userEvent.type(field, 'раз{Enter}два');
    expect(value).toBe('раз\nдва');
  });

  it('marks a word that a phone keyboard composes after the style was switched on', () => {
    let value = '';
    render(<Probe start="" onValue={(next) => (value = next)} />);
    const field = screen.getByRole<RichFieldElement>('textbox', { name: 'Поле' });
    field.focus();
    field.setSelectionRange(0, 0);
    act(() => {
      field.toggleMark('bold');
    });
    fireEvent.compositionStart(field);
    const line = field.querySelector('div') ?? field;
    line.textContent = 'слово';
    window.getSelection()?.setBaseAndExtent(line.firstChild as Node, 5, line.firstChild as Node, 5);
    act(() => {
      fireEvent.compositionEnd(field);
    });
    expect(value).toBe('**слово**');
  });
});
