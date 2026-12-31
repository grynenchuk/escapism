import { Fragment } from 'react';
import { Link } from 'react-router';

import { type Item, sparks, usePurchase, useWallet } from '@/features/economy/api';
import { Spark } from '@/features/economy/Spark';
import { FRAMES } from '@/features/stories/textStyle';
import type { useStoryThings } from '@/features/stories/things';
import { RichText } from '@/shared/components/RichText';

import '@/pages/reader/verse.css';

import { type Align, alignClass, ALIGNS } from './align';
import { type Frame, FREE_FRAMES, WorkFrame } from './WorkFrame';

const SAMPLE = 'Тут буде твій текст,\nрядок за рядком,\nі рамка довкола нього.';
const LINES = 12;
const LETTERS = 500;

/** The beginning of the text, enough to see the frame around it. */
const opening = (text: string) =>
  text.trim().split('\n').slice(0, LINES).join('\n').slice(0, LETTERS).trim() || SAMPLE;

/** A frame for the work, tried on its own text. One from the shop is kept only once it is bought. */
export function FramePicker({
  verse = false,
  align,
  onAlign,
  lines,
  onLines,
  frame,
  kept,
  text,
  things,
  onPick,
}: {
  /** A poem moves as a block; prose is set line by line. */
  verse?: boolean;
  align: Align;
  onAlign: (align: Align) => void;
  lines: Align;
  onLines: (lines: Align) => void;
  frame: Frame;
  /** The one the work already has: it stays free to choose. */
  kept: Frame;
  text: string;
  things: ReturnType<typeof useStoryThings>;
  onPick: (frame: Frame) => void;
}) {
  const price = (id: Frame) => {
    const item = things.find('frame', id);
    return item && !item.owned && id !== kept ? item : undefined;
  };
  const missing = price(frame);
  const options: (readonly [Frame, string])[] = [
    ['', 'Без рамки'],
    ...FREE_FRAMES,
    ...FRAMES.filter(([id]) => things.find('frame', id)),
  ];
  return (
    <section className="draft-card" aria-labelledby="frame-heading">
      <h2 id="frame-heading">Рамка</h2>
      <div
        className={`wf-stage ${verse ? 'is-verse' : ''} ${alignClass(align, lines)}`}
        role="group"
        aria-label="Так побачать читачі"
      >
        <WorkFrame frame={frame}>
          <div className="wk-lines">
            <RichText text={opening(text)} compact />
          </div>
        </WorkFrame>
      </div>
      {(
        [
          ['Блок тексту', align, onAlign],
          ['Рядки в блоці', lines, onLines],
        ] as const
      ).map(([name, chosen, choose]) => (
        <Fragment key={name}>
          <span className="wf-label">{name}</span>
          <div className="wf-choice" role="group" aria-label={name}>
            {ALIGNS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={chosen === id}
                onClick={() => {
                  choose(id);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </Fragment>
      ))}
      {missing ? <Unlock key={missing.id} item={missing} /> : null}
      <div className="wf-choice" role="group" aria-label="Рамка твору">
        {options.map(([id, label]) => {
          const item = price(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={frame === id}
              onClick={() => {
                onPick(id);
              }}
            >
              {label}
              {item ? (
                <small>
                  <Spark size={12} /> <span className="sr-only">Ціна, Іскорок: </span>
                  {item.price}
                </small>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Unlock({ item }: { item: Item }) {
  const purchase = usePurchase();
  const balance = useWallet().data?.balance;
  const short = balance === undefined ? 0 : item.price - balance;
  return (
    <div className="wf-unlock" role="status">
      <span>
        {purchase.isError
          ? purchase.error.message
          : short > 0
            ? `Це лише приміряння: бракує ${sparks(short)}.`
            : 'Це лише приміряння. Відкрий рамку назавжди, для творів та історій, і вона збережеться.'}
      </span>
      {short > 0 ? (
        <Link to="/rewards" target="_blank" className="feed-ghost">
          Заробити
        </Link>
      ) : (
        <button
          type="button"
          className="feed-pill"
          disabled={purchase.isPending}
          onClick={() => {
            purchase.mutate(item);
          }}
        >
          {purchase.isPending ? 'Відкриваємо…' : `Відкрити за ${sparks(item.price)}`}
        </button>
      )}
    </div>
  );
}
