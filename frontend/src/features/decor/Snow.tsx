import { useEffect, useRef } from 'react';

import type { Decor } from './api';

type Amount = Decor['snow']['amount'];

/** Square pixels of the page for each flake, so a phone and a wide monitor look equally snowy. */
const ROOM: Record<Amount, number> = { light: 42_000, medium: 24_000, thick: 13_000 };
const MOST = 160;
/** An icy blue seen on both light and dark paper, whichever theme from the shop is on. */
const COLOUR = '#93acca';
/** Every so many flakes one is a small crystal; the rest are soft dots. */
const CRYSTAL_EVERY = 7;

interface Flake {
  x: number;
  y: number;
  size: number;
  speed: number;
  sway: number;
  phase: number;
  opacity: number;
  crystal: boolean;
}

function flake(index: number, width: number, height: number): Flake {
  // Nearer flakes are larger, faster and clearer.
  const near = Math.random();
  const crystal = index % CRYSTAL_EVERY === 0;
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    size: crystal ? 4 + near * 2.5 : 1.2 + near * 1.8,
    speed: 12 + near * 20,
    sway: 6 + Math.random() * 14,
    phase: Math.random() * Math.PI * 2,
    opacity: crystal ? 0.4 + near * 0.2 : 0.3 + near * 0.35,
    crystal,
  };
}

function drawCrystal(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  turn: number,
) {
  pen.beginPath();
  for (let arm = 0; arm < 6; arm++) {
    const angle = turn + (arm * Math.PI) / 3;
    const [dx, dy] = [Math.cos(angle) * size, Math.sin(angle) * size];
    pen.moveTo(x, y);
    pen.lineTo(x + dx, y + dy);
    for (const side of [-1, 1]) {
      const twig = angle + (side * Math.PI) / 4;
      pen.moveTo(x + dx * 0.55, y + dy * 0.55);
      pen.lineTo(
        x + dx * 0.55 + Math.cos(twig) * size * 0.35,
        y + dy * 0.55 + Math.sin(twig) * size * 0.35,
      );
    }
  }
  pen.stroke();
}

/** Slow, sparse snow over the page, or over its positioned parent when `inside`. */
export function Snow({ amount, inside = false }: { amount: Amount; inside?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const pen = canvas?.getContext('2d');
    if (!canvas || !pen) return;
    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let frame = 0;
    let before: number | undefined;

    const fit = () => {
      const [oldWidth, oldHeight] = [width, height];
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      // Resizing a canvas resets its pen.
      pen.scale(scale, scale);
      pen.fillStyle = COLOUR;
      pen.strokeStyle = COLOUR;
      pen.lineWidth = 0.9;
      pen.lineCap = 'round';
      const count = Math.min(MOST, Math.ceil((width * height) / ROOM[amount]));
      // Flakes already falling keep their place: a phone resizes the page whenever its bar hides.
      flakes = Array.from({ length: count }, (_, index) => {
        const old = flakes[index];
        if (!old || !oldWidth || !oldHeight) return flake(index, width, height);
        return { ...old, x: (old.x * width) / oldWidth };
      });
    };

    const draw = (now: number) => {
      // After a hidden tab the snow goes on from where it was instead of jumping.
      const passed = Math.min((now - (before ?? now)) / 1000, 0.1);
      before = now;
      pen.clearRect(0, 0, width, height);
      for (const one of flakes) {
        one.y += one.speed * passed;
        one.phase += passed * 0.6;
        if (one.y > height + 10) {
          one.y = -10;
          one.x = Math.random() * width;
        }
        const x = one.x + Math.sin(one.phase) * one.sway;
        pen.globalAlpha = one.opacity;
        if (one.crystal) drawCrystal(pen, x, one.y, one.size, one.phase * 0.4);
        else {
          pen.beginPath();
          pen.arc(x, one.y, one.size, 0, Math.PI * 2);
          pen.fill();
        }
      }
      frame = requestAnimationFrame(draw);
    };

    const observer = new ResizeObserver(fit);
    observer.observe(canvas);
    fit();
    frame = requestAnimationFrame(draw);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [amount]);

  return <canvas ref={ref} aria-hidden="true" className={inside ? 'snow snow-inside' : 'snow'} />;
}
