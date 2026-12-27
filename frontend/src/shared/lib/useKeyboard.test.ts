import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useKeyboard } from './useKeyboard';

const view = Object.assign(new EventTarget(), { width: 375, height: 800, scale: 1 });
const hidden = () => document.documentElement.classList.contains('is-keyboard-open');

function resize(height: number, width = 375) {
  Object.assign(view, { height, width });
  view.dispatchEvent(new Event('resize'));
}

beforeEach(() => {
  Object.assign(view, { width: 375, height: 800 });
  vi.stubGlobal('visualViewport', view);
  document.body.innerHTML = '<input id="a"><textarea id="b"></textarea><select id="c"></select>';
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const field = (id: string) => document.getElementById(id) as HTMLElement;

it('gives the tab bar away only while the keyboard is up', () => {
  renderHook(() => {
    useKeyboard();
  });
  field('a').focus();
  expect(hidden()).toBe(false);
  resize(480);
  expect(hidden()).toBe(true);
  // Android's "back" puts the keyboard away and leaves the focus where it was.
  resize(800);
  expect(document.activeElement).toBe(field('a'));
  expect(hidden()).toBe(false);
});

it('keeps it away from one field to the next and returns it on leaving', () => {
  renderHook(() => {
    useKeyboard();
  });
  field('a').focus();
  resize(480);
  field('b').focus();
  expect(hidden()).toBe(true);
  field('b').blur();
  expect(hidden()).toBe(false);
});

it('takes neither the bars of the browser nor a turned phone for a keyboard', () => {
  renderHook(() => {
    useKeyboard();
  });
  field('a').focus();
  resize(710);
  expect(hidden()).toBe(false);
  resize(340, 800);
  expect(hidden()).toBe(false);
});
