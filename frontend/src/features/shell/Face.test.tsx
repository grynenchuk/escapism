import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { Photo } from './Face';

const picture = () => document.querySelector('img');
const tell = (what: 'load' | 'error') => {
  const image = picture();
  if (image) fireEvent[what](image);
};

it('asks for the small copy and keeps the letters until it has come', () => {
  render(<Photo id="one" letters="ОК" />);
  expect(picture()).toHaveAttribute('src', '/api/v1/media/one/thumb');
  expect(picture()).toHaveAttribute('loading', 'lazy');
  expect(screen.getByText('ОК')).toBeInTheDocument();

  tell('load');
  expect(screen.queryByText('ОК')).toBeNull();
});

it('leaves the letters when the picture does not load, and tries again with another one', () => {
  const { rerender } = render(<Photo id="one" letters="ОК" />);
  tell('error');
  expect(picture()).toBeNull();
  expect(screen.getByText('ОК')).toBeInTheDocument();

  rerender(<Photo id="two" letters="ОК" />);
  expect(picture()).toHaveAttribute('src', '/api/v1/media/two/thumb');
});

it('lets a face at the top of the page go ahead of other pictures', () => {
  render(<Photo id="one" letters="ОК" first />);
  expect(picture()).toHaveAttribute('loading', 'eager');
  expect(picture()).toHaveAttribute('fetchpriority', 'high');
});
