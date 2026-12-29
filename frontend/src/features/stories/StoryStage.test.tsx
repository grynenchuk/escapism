import { readFileSync } from 'node:fs';

import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { StoryText } from './api';
import { StoryCanvas } from './StoryStage';

const TEXT: StoryText = {
  text: 'Ґанок',
  x: 50,
  y: 50,
  size: 'medium',
  color: '#ffffff',
  plate: false,
  font: 'classic',
  align: 'center',
};

const css = readFileSync('src/features/stories/stories.css', 'utf8');

it('names a face of its own for every style of text', () => {
  const faces = ['classic', 'modern', 'book', 'typewriter', 'headline'].map((font) => {
    const rule = new RegExp(`\\.is-font-${font} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
    // The site's variables are one and the same face, and the shop changes them for one viewer only.
    expect(rule).not.toContain('var(--f');
    // A face that comes with the site, so it looks the same on every device.
    expect(rule).toMatch(/font-family: '[^']+ Variable'/);
    return rule.replace(/\s+/g, ' ');
  });
  expect(new Set(faces).size).toBe(5);
});

it('drags a text by the place it was taken by', () => {
  const onMove = vi.fn();
  render(<StoryCanvas media={null} texts={[TEXT]} onMove={onMove} />);
  const words = screen.getByText('Ґанок');
  const canvas = words.parentElement;
  if (!canvas) throw new Error('no canvas');
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 400));
  vi.spyOn(words, 'getBoundingClientRect').mockReturnValue(new DOMRect(50, 180, 100, 40));
  words.setPointerCapture = vi.fn();
  words.hasPointerCapture = () => true;
  const at = (clientX: number, clientY: number) => ({ clientX, clientY, pointerId: 1 });
  fireEvent(words, createEvent.pointerDown(words, at(145, 190)));
  fireEvent(words, createEvent.pointerMove(words, at(146, 194)));
  expect(onMove).toHaveBeenCalledWith(0, 50.5, 51);
});

it('keeps the hidden radios of the editor inside their labels', () => {
  // Placed from the window instead, a chosen font scrolled the whole editor out of sight.
  expect(css).toMatch(/\.st-tools label \{\s*position: relative;/);
});
