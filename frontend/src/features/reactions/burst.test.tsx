import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PoeticIcon } from './PoeticIcon';

describe('a reaction as it is given', () => {
  it('lets its theme out once, and not when it is taken back', () => {
    render(
      <>
        <button type="button">
          <PoeticIcon kind="rose" />
        </button>
        <button type="button" aria-pressed="true">
          <PoeticIcon kind="hug" />
        </button>
      </>,
    );
    const [give, takeBack] = screen.getAllByRole('button');
    fireEvent.click(takeBack as HTMLElement);
    expect(document.querySelector('.rx-burst')).toBeNull();
    fireEvent.click(give as HTMLElement);
    expect(document.querySelectorAll('.rx-burst')).toHaveLength(1);
    expect(document.querySelectorAll('.rx-burst .rx-bit')).toHaveLength(14);
  });
});
