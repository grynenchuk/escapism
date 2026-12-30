import { readFileSync } from 'node:fs';

import { act, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { StoryText } from './api';
import { StoryCanvas } from './StoryStage';
import { FONTS, turn } from './textStyle';
import { useTextGestures } from './useTextGestures';

const TEXT: StoryText = {
  text: 'Ґанок',
  x: 50,
  y: 50,
  size: 'medium',
  scale: 1,
  angle: 0,
  color: '#ffffff',
  plate: false,
  font: 'classic',
  align: 'center',
};

const css = readFileSync('src/features/stories/stories.css', 'utf8');

it('names a face of its own for every style of text', () => {
  const faces = FONTS.map(([font]) => {
    const rule = new RegExp(`\\.is-font-${font} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
    // The site's variables are one and the same face, and the shop changes them for one viewer only.
    expect(rule).not.toContain('var(--f');
    // A face that comes with the site, so it looks the same on every device.
    expect(rule).toMatch(/font-family: '[^']+ Variable'/);
    return rule.replace(/\s+/g, ' ');
  });
  expect(new Set(faces).size).toBe(7);
});

const onChange = vi.fn();
const onRemove = vi.fn();
const onTap = vi.fn();

function Stage() {
  const { hands, held } = useTextGestures({ texts: [TEXT], onChange, onRemove, onTap });
  return (
    <div data-testid="stage" {...hands}>
      <StoryCanvas
        media={null}
        texts={[TEXT]}
        edit={{ hidden: null, held: held?.index ?? null, onKey: vi.fn() }}
      />
    </div>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

function lay() {
  render(<Stage />);
  const stage = screen.getByTestId('stage');
  const words = screen.getByText('Ґанок');
  vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 400));
  vi.spyOn(words, 'getBoundingClientRect').mockReturnValue(new DOMRect(50, 180, 100, 40));
  stage.setPointerCapture = vi.fn();
  stage.releasePointerCapture = vi.fn();
  stage.hasPointerCapture = () => true;
  const finger = (on: Element, kind: 'Down' | 'Move' | 'Up', id: number, x: number, y: number) => {
    act(() => {
      fireEvent(
        on,
        createEvent[`pointer${kind}`](on, { pointerId: id, clientX: x, clientY: y, button: 0 }),
      );
    });
  };
  return { stage, words, finger };
}

it('drags a text by the place it was taken by', () => {
  const { stage, words, finger } = lay();
  finger(words, 'Down', 1, 145, 190);
  finger(stage, 'Move', 1, 185, 230);
  expect(onChange).toHaveBeenLastCalledWith(0, expect.objectContaining({ x: 70, y: 60 }));
  finger(stage, 'Up', 1, 185, 230);
  expect(onRemove).not.toHaveBeenCalled();
});

it('stretches and turns a text with two fingers', () => {
  const { stage, words, finger } = lay();
  finger(words, 'Down', 1, 80, 200);
  finger(stage, 'Down', 2, 120, 200);
  // Twice as far apart, and a quarter of a turn.
  finger(stage, 'Move', 1, 100, 160);
  finger(stage, 'Move', 2, 100, 240);
  const last = onChange.mock.lastCall?.[1] as Partial<StoryText>;
  expect(last.scale).toBeCloseTo(2, 1);
  expect(last.angle).toBeCloseTo(90, 0);
});

it('takes away a text let go over the bin', () => {
  const { stage, words, finger } = lay();
  finger(words, 'Down', 1, 100, 200);
  finger(stage, 'Move', 1, 100, 370);
  finger(stage, 'Up', 1, 100, 370);
  expect(onRemove).toHaveBeenCalledWith(0);
});

it('keeps a turn between half a circle to the left and to the right', () => {
  expect([turn(270), turn(-190), turn(2), turn(45.26)]).toEqual([-90, 170, 0, 45.3]);
});
