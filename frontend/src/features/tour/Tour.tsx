import '@/features/economy/economy.css';
import './tour.css';

import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import type { Me } from '@/features/auth/session';
import { Amount } from '@/features/economy/Spark';
import { Button, ButtonLink } from '@/shared/components/Button';

import { useEndTour } from './api';
import { stepsFor, type TourStep } from './steps';

// Survives a reload in the middle of the way, but not the closing of the tab. Each person has their own.
const placeOf = (me: Me) => `escapism.tour.${me.id}`;
const GIFT = 50;
const GAP = 14;
const CARD = { width: 368, height: 290 };

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** Where the person stopped, if they are still on the page that step is about. */
function savedPlace(me: Me, pathname: string): number | null {
  const saved = sessionStorage.getItem(placeOf(me));
  const at = saved === null ? -1 : Number(saved);
  return stepsFor(me)[at]?.path === pathname ? at : null;
}

function visible(selector: string): Element | undefined {
  return [...document.querySelectorAll(selector)].find((element) => {
    const { width, height } = element.getBoundingClientRect();
    return width > 0 && height > 0;
  });
}

/** Where the step's element is now. Pages load and move, so it is looked for until the step ends. */
function useBox(step: TourStep | undefined): Box | null {
  const [found, setFound] = useState<{ step: TourStep; box: Box } | null>(null);
  useEffect(() => {
    const selector = step?.find;
    if (!selector) return;
    let brought: Element | undefined;
    const look = () => {
      const element = visible(selector);
      if (!element) {
        setFound(null);
        return;
      }
      if (element !== brought) {
        brought = element;
        element.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
      const rect = element.getBoundingClientRect();
      const top = Math.max(4, rect.top - 6);
      const left = Math.max(4, rect.left - 6);
      const box = {
        top,
        left,
        width: Math.min(window.innerWidth - 4, rect.right + 6) - left,
        height: Math.min(window.innerHeight - 4, rect.bottom + 6) - top,
      };
      setFound((last) =>
        last?.step === step &&
        last.box.top === box.top &&
        last.box.left === box.left &&
        last.box.width === box.width &&
        last.box.height === box.height
          ? last
          : { step, box },
      );
    };
    look();
    const timer = window.setInterval(look, 150);
    window.addEventListener('scroll', look, true);
    window.addEventListener('resize', look);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('scroll', look, true);
      window.removeEventListener('resize', look);
    };
  }, [step]);
  return found && found.step === step ? found.box : null;
}

/** Beside the lit element where there is room; on a phone at the edge farther from it. */
function placed(box: Box): CSSProperties {
  const { innerWidth: width, innerHeight: height } = window;
  const middle = box.top + box.height / 2;
  if (width < 640) {
    return { left: 12, ...(middle > height / 2 ? { top: 12 } : { bottom: 12 }) };
  }
  const right = box.left + box.width + GAP;
  const top = Math.max(12, Math.min(box.top, height - CARD.height - 12));
  if (right + CARD.width < width) return { left: right, top };
  if (box.left > CARD.width + GAP + 12) return { left: box.left - GAP - CARD.width, top };
  const left = Math.max(12, Math.min(box.left, width - CARD.width - 12));
  if (box.top + box.height + GAP + CARD.height < height)
    return { left, top: box.top + box.height + GAP };
  if (box.top > CARD.height + GAP) return { left, bottom: height - box.top + GAP };
  return { right: 12, bottom: 12 };
}

/**
 * The first walk through the site, as in a game: it opens the real pages, lights up one thing at a
 * time and lets the person press it. Offered once to a newcomer; `asked` starts it again from the menu.
 */
export function Tour({ me, asked, onClose }: { me: Me; asked: boolean; onClose: () => void }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const end = useEndTour();
  const [at, setAt] = useState(() => savedPlace(me, pathname));
  const [dismissed, setDismissed] = useState(false);
  const steps = stepsFor(me);
  const index = at === null ? null : Math.min(at, steps.length - 1);
  const [current, setCurrent] = useState<{ id: string; step: TourStep } | null>(null);
  const wanted = index === null ? undefined : steps[index];
  // The same object while the step lasts, whatever is drawn again around it.
  if (wanted && current?.id !== wanted.id) setCurrent({ id: wanted.id, step: wanted });
  const step = wanted ? (current?.id === wanted.id ? current.step : wanted) : undefined;
  const box = useBox(step);
  const heading = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const offered = asked || (!me.toured && !dismissed && pathname === '/reader');
  const open = step !== undefined || offered;
  const last = index !== null && index === steps.length - 1;

  const go = (next: number) => {
    const target = steps[next];
    if (!target) return;
    sessionStorage.setItem(placeOf(me), String(next));
    setAt(next);
    // Read now, not at drawing: the pressed link may have led there already.
    if (window.location.pathname !== target.path) void navigate(target.path);
  };
  const close = (finished: boolean) => {
    sessionStorage.removeItem(placeOf(me));
    setAt(null);
    setDismissed(true);
    onClose();
    if (finished || !me.toured) end.mutate(finished);
  };

  useEffect(() => {
    if (open) heading.current?.focus({ preventScroll: true });
  }, [open, step]);

  // Pressing the lit element does its own work, and the tour follows.
  const follow = useRef<() => void>(() => undefined);
  useEffect(() => {
    follow.current = () => {
      if (index !== null) go(index + 1);
    };
  });
  useEffect(() => {
    const selector = step?.act ? step.find : undefined;
    if (!selector) return;
    const pressed = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(selector)) return;
      window.setTimeout(() => {
        follow.current();
      }, 0);
    };
    document.addEventListener('click', pressed, true);
    return () => {
      document.removeEventListener('click', pressed, true);
    };
  }, [step]);

  // Heard on the whole page: the focus may be on the lit element.
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close(false);
    }
    if (event.key !== 'Tab') return;
    const stops = [...(card.current?.querySelectorAll<HTMLElement>('a, button') ?? [])];
    const edge = event.shiftKey ? stops[0] : stops.at(-1);
    const from = document.activeElement;
    if (from === edge || (event.shiftKey && from === heading.current)) {
      event.preventDefault();
      (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
    }
  };
  const listen = useRef(keys);
  useEffect(() => {
    listen.current = keys;
  });
  useEffect(() => {
    if (!open) return;
    const heard = (event: KeyboardEvent) => {
      listen.current(event);
    };
    document.addEventListener('keydown', heard);
    return () => {
      document.removeEventListener('keydown', heard);
    };
  }, [open]);

  if (!open) return null;

  return (
    <>
      {box ? <Covers box={box} pressable={Boolean(step?.act)} /> : <div className="tour-shade" />}
      {box ? <div className={`tour-spot ${step?.act ? 'is-act' : ''}`} style={{ ...box }} /> : null}
      <div
        ref={card}
        key={step?.id ?? 'offer'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        className={`tour-card ${box ? '' : 'is-centred'}`}
        style={box ? placed(box) : undefined}
      >
        {index === null ? null : (
          <>
            <p className="tour-count">
              Крок {index + 1} з {steps.length}
            </p>
            <div className="tour-bar" aria-hidden="true">
              <span style={{ width: `${String(((index + 1) / steps.length) * 100)}%` }} />
            </div>
          </>
        )}
        <h2 id="tour-title" ref={heading} tabIndex={-1}>
          {step ? step.title : `Вітаємо, ${me.alias}!`}
        </h2>
        <p id="tour-text">
          {step
            ? step.text
            : 'Покажемо, де читати, де писати й що таке Іскорки. Це коротка прогулянка сайтом, її можна зупинити будь-коли.'}
        </p>
        {step?.act && box ? <p className="tour-act">{step.act}</p> : null}
        {/* Paid once; on a repeated walk nothing is promised. */}
        {!me.toured && (!step || last) ? (
          <p className="tour-gift">
            {last ? 'Твій подарунок:' : 'У кінці чекає подарунок:'} <Amount value={GIFT} />
          </p>
        ) : null}
        {last ? (
          <div className="tour-links">
            {[
              ['/read', 'Прочитати твір'],
              ['/people', 'Знайти авторів'],
              ['/account', 'Заповнити профіль'],
            ].map(([to = '', label]) => (
              <ButtonLink
                key={to}
                to={to}
                look="secondary"
                onClick={() => {
                  close(true);
                }}
              >
                {label}
              </ButtonLink>
            ))}
          </div>
        ) : null}
        <div className="tour-buttons">
          {last ? null : (
            <Button
              look="quiet"
              onClick={() => {
                close(false);
              }}
            >
              {step ? 'Завершити' : 'Не зараз'}
            </Button>
          )}
          {index ? (
            <Button
              look="secondary"
              onClick={() => {
                go(index - 1);
              }}
            >
              Назад
            </Button>
          ) : null}
          <Button
            onClick={() => {
              if (last) close(true);
              else go(index === null ? 0 : index + 1);
            }}
          >
            {last
              ? me.toured
                ? 'Готово'
                : 'Забрати подарунок'
              : step
                ? 'Далі'
                : 'Почати прогулянку'}
          </Button>
        </div>
      </div>
    </>
  );
}

/** Nothing but the lit element can be pressed, and that only when the step asks for it. */
function Covers({ box, pressable }: { box: Box; pressable: boolean }) {
  if (!pressable) return <div className="tour-cover" style={{ inset: 0 }} />;
  const bottom = box.top + box.height;
  return (
    <>
      <div className="tour-cover" style={{ top: 0, left: 0, right: 0, height: box.top }} />
      <div className="tour-cover" style={{ top: bottom, left: 0, right: 0, bottom: 0 }} />
      <div
        className="tour-cover"
        style={{ top: box.top, left: 0, width: box.left, height: box.height }}
      />
      <div
        className="tour-cover"
        style={{ top: box.top, left: box.left + box.width, right: 0, height: box.height }}
      />
    </>
  );
}
