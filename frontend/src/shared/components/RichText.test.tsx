import { render } from '@testing-library/react';
import { expect, it } from 'vitest';

import { RichText } from './RichText';

it('draws the empty lines of a work as gaps and keeps its text whole', () => {
  const text = 'Перший\n\nДругий\nТретій\n \n\n**Четвертий**';
  const { container } = render(<RichText text={text} compact />);
  const gaps = [...container.querySelectorAll('.rt-gap')];
  expect(gaps.map((gap) => gap.classList.contains('is-wide'))).toEqual([false, true]);
  expect(container.textContent).toBe(text.replaceAll('**', ''));
});

it('leaves empty lines alone everywhere else', () => {
  const { container } = render(<RichText text={'Раз\n\nДва'} />);
  expect(container.querySelector('.rt-gap')).toBeNull();
});
