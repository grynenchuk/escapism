import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useFullScreenChat } from './useFullScreenChat';

const root = document.documentElement;
const view = Object.assign(new EventTarget(), { height: 700, offsetTop: 0, scale: 1 });
const placed = () => [
  root.style.getPropertyValue('--chat-top'),
  root.style.getPropertyValue('--chat-height'),
];

function look(height: number, offsetTop: number) {
  Object.assign(view, { height, offsetTop });
  view.dispatchEvent(new Event('resize'));
}

beforeEach(() => {
  Object.assign(view, { height: 700, offsetTop: 0 });
  vi.stubGlobal('visualViewport', view);
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
    run();
    return 0;
  });
  vi.spyOn(root, 'clientHeight', 'get').mockReturnValue(700);
  document.body.innerHTML = '<textarea></textarea>';
  renderHook(() => {
    useFullScreenChat(true);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const field = () => document.querySelector('textarea') as HTMLElement;

it('fits the chat above the keyboard that iOS lays over the page', () => {
  field().focus();
  look(380, 170);
  expect(placed()).toEqual(['170px', '380px']);
});

it('stands whole again without the keyboard, even where Safari still reports the old place', () => {
  field().focus();
  look(380, 170);
  field().blur();
  expect(placed()).toEqual(['', '']);
  // Back from another app: the height is right, the offset is stale.
  look(700, 170);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(placed()).toEqual(['', '']);
  // The same with the field still focused.
  field().focus();
  look(700, 170);
  expect(placed()).toEqual(['', '']);
});
