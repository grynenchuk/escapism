import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  vi.restoreAllMocks();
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

it('takes back the strip iOS leaves where the keyboard was', () => {
  vi.useFakeTimers();
  const scroll = vi.fn();
  vi.stubGlobal('scrollTo', scroll);
  vi.stubGlobal('scrollY', 260);
  renderHook(() => {
    useKeyboard();
  });
  field('a').focus();
  resize(480);
  vi.runAllTimers();
  expect(scroll).not.toHaveBeenCalled();
  field('a').blur();
  resize(800);
  vi.runAllTimers();
  expect(scroll).toHaveBeenCalledWith(0, 0);
  vi.useRealTimers();
});

describe('a screenshot', () => {
  const shoot = (between: () => void = () => undefined) => {
    vi.useFakeTimers();
    renderHook(() => {
      useKeyboard();
    });
    field('b').focus();
    resize(480);
    const focus = vi.spyOn(field('b'), 'focus');
    window.dispatchEvent(new Event('blur'));
    resize(800);
    between();
    window.dispatchEvent(new Event('focus'));
    vi.runAllTimers();
    vi.useRealTimers();
    return focus;
  };
  const phone = (name: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(name);

  it('gives the keyboard back on Android', () => {
    phone('Mozilla/5.0 (Linux; Android 14)');
    expect(shoot()).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(field('b'));
  });

  it('leaves the field alone where a page cannot call the keyboard', () => {
    phone('Mozilla/5.0 (iPhone)');
    expect(shoot()).not.toHaveBeenCalled();
  });

  it('leaves it alone after another app', () => {
    phone('Mozilla/5.0 (Linux; Android 14)');
    const away = shoot(() => {
      vi.spyOn(document, 'hidden', 'get').mockReturnValueOnce(true);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(away).not.toHaveBeenCalled();
  });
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
