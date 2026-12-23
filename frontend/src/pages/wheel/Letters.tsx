import '@fontsource/marck-script/index.css';
import './letters.css';

import { X } from 'lucide-react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

import {
  type LetterDraw,
  type LetterWin,
  sparks,
  useOpenLetter,
  useRefresh,
} from '@/features/economy/api';
import { Spark } from '@/features/economy/Spark';
import { Notice } from '@/shared/components/Notice';

import { Envelope, EnvelopeBack, EnvelopeFlap, EnvelopePocket, EnvelopeSeal } from './Envelope';
import { type Letter, LETTERS } from './letter-texts';

/** Sparks that fly from the broken seal. */
const BURST = 12;

/**
 * Nine sealed letters beside the wheel: one a day may be opened for free. There is a verse in each and
 * a win the server decides; which envelope is picked changes the verse, not the odds.
 */
export function Letters({ draw }: { draw: LetterDraw }) {
  const pick = useOpenLetter();
  const refresh = useRefresh();
  const [reading, setReading] = useState<LetterWin | null>(null);
  // Known here before the balances are refreshed, so nothing else can be picked meanwhile.
  const opened = pick.data ?? draw.opened;
  const letter = reading ? LETTERS[reading.envelope] : undefined;

  return (
    <section className="ltr-panel" aria-labelledby="ltr-title">
      <h2 id="ltr-title">Листи без адреси</h2>
      <p className="ltr-lead">
        {opened
          ? 'Сьогоднішній лист уже твій, його можна перечитати. Решта чекає до завтра.'
          : 'Обери один конверт на день: усередині вірш і виграш. Це безкоштовно.'}
      </p>
      <ul className="ltr-grid">
        {LETTERS.map((one, at) => {
          const mine = opened?.envelope === at;
          return (
            <li key={one.title} style={{ '--at': at } as CSSProperties}>
              <button
                type="button"
                className={`ltr-pick ${mine ? 'is-mine' : ''} ${pick.isPending && pick.variables === at ? 'is-opening' : ''}`}
                aria-haspopup="dialog"
                disabled={pick.isPending || (opened !== null && !mine)}
                onClick={() => {
                  if (opened) setReading(opened);
                  else pick.mutate(at, { onSuccess: setReading });
                }}
              >
                <span className="ltr-art">
                  <Envelope at={at} />
                </span>
                <span className="ltr-name">{one.title}</span>
                {mine ? <span className="ltr-mark">Відкрито сьогодні</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {pick.isError ? <Notice tone="error" title={pick.error.message} /> : null}
      <details className="ltr-odds">
        <summary>Що може бути всередині</summary>
        <ul className="eco-list">
          {draw.prizes.map((prize) => (
            <li key={prize.code}>
              <span>
                {sparks(prize.amount)}
                {prize.item ? <small>і предмет, якого немає в продажу</small> : null}
              </span>
              <strong>{prize.chance.toLocaleString('uk-UA')}%</strong>
            </li>
          ))}
        </ul>
        <p className="eco-quiet">Шанси однакові для всіх конвертів, виграш визначає сервер.</p>
      </details>
      {letter && reading ? (
        <OpenLetter
          letter={letter}
          win={reading}
          onClose={() => {
            setReading(null);
            void refresh();
          }}
        />
      ) : null}
    </section>
  );
}

function OpenLetter({
  letter,
  win,
  onClose,
}: {
  letter: Letter;
  win: LetterWin;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    // Older engines (and jsdom) may lack showModal; the open attribute still shows the letter.
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);

  return (
    // Escape is handled by <dialog>; a press outside the letter closes it too.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events
    <dialog
      ref={ref}
      className="ltr-dialog"
      aria-labelledby="ltr-open-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ltr-scene">
        <EnvelopeBack at={win.envelope} />
        <EnvelopeFlap at={win.envelope} />
        <div className="ltr-slot">
          <article className="ltr-sheet">
            <h3 id="ltr-open-title">{letter.title}</h3>
            <p className="ltr-verse">
              {letter.lines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </p>
            <p className="ltr-from">— {letter.from}</p>
            <p className="ltr-win">
              <Spark size={24} glow />
              <strong>+{sparks(win.amount)}</strong>
              {win.item_name ? <small>і «{win.item_name}» у твоїй колекції</small> : null}
            </p>
          </article>
        </div>
        <EnvelopePocket at={win.envelope} />
        <EnvelopeSeal at={win.envelope} />
        <span className="ltr-burst" aria-hidden="true">
          {Array.from({ length: BURST }, (_, at) => (
            <i key={at} style={{ '--turn': `${String((at * 360) / BURST)}deg` } as CSSProperties} />
          ))}
        </span>
        <button type="button" className="ltr-close" aria-label="Закрити лист" onClick={onClose}>
          <X aria-hidden="true" size={20} />
        </button>
      </div>
    </dialog>
  );
}
