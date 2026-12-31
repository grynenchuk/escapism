import { Check, CircleQuestionMark, Lock, Star } from 'lucide-react';
import { useId, useState } from 'react';

import { Amount } from '@/features/economy/Spark';

import { CATEGORIES, day, holders, ICONS, number, RARITY } from './labels';
import { ProgressBars } from './ProgressBars';
import type { Achievement } from './types';

/** One achievement. `ladder`: every step of its series, shown as levels under the card. */
export function AchievementCard({
  item,
  ladder = [],
  target = false,
}: {
  item: Achievement;
  ladder?: Achievement[];
  /** The one a notification led to: it is marked and takes the focus. */
  target?: boolean;
}) {
  const [asked, setAsked] = useState(false);
  const hint = useId();
  const Icon = ICONS[item.icon] ?? Star;
  const earned = item.earned_at !== null;
  const share = holders(item.share);
  return (
    <li
      className="hn-card"
      data-rarity={item.rarity}
      data-earned={earned}
      data-target={target || undefined}
      tabIndex={target ? -1 : undefined}
    >
      <button
        type="button"
        className="hn-ask"
        aria-label={`Як отримати: ${item.title}`}
        title="Як отримати"
        aria-expanded={asked}
        aria-controls={hint}
        onClick={() => {
          setAsked(!asked);
        }}
      >
        <CircleQuestionMark aria-hidden="true" size={20} />
      </button>
      <span className="hn-badge" aria-hidden="true">
        <Icon size={24} />
      </span>
      <div className="hn-card-text">
        <p className="hn-kicker">
          {CATEGORIES[item.category] ?? item.category}
          {item.rarity === 'common' ? null : ` · ${RARITY[item.rarity]}`}
        </p>
        <h4>{item.title}</h4>
        {/* Both sides share one place, so asking never changes the size of the card. */}
        <div className="hn-sides">
          <div className="hn-side" style={{ visibility: asked ? 'hidden' : 'visible' }}>
            {item.meaning ? <p>{item.meaning}</p> : null}
            {ladder.length > 1 ? (
              <ol className="hn-levels" aria-label={`Рівні: ${item.title}`}>
                {ladder.map((step) => (
                  <li
                    key={step.id}
                    data-earned={step.earned_at !== null}
                    data-current={step.id === item.id}
                    title={step.title}
                  >
                    {step.earned_at ? <Check aria-hidden="true" size={12} /> : null}
                    {number(step.goal ?? 0)}
                    <span className="sr-only">
                      {step.earned_at ? `: «${step.title}» отримано` : `: «${step.title}» попереду`}
                    </span>
                  </li>
                ))}
              </ol>
            ) : null}
            <div className="hn-foot">
              {item.earned_at ? (
                <p className="hn-date">Отримано {day(item.earned_at)}</p>
              ) : (
                <>
                  <ProgressBars name={item.title} steps={item.progress} />
                  <p className="hn-date">
                    <Lock aria-hidden="true" size={13} /> Нагорода:{' '}
                    <Amount value={item.reward} size={13} />
                  </p>
                </>
              )}
              {share ? <p className="hn-date">{share}</p> : null}
            </div>
          </div>
          <p
            id={hint}
            className="hn-side hn-condition"
            style={{ visibility: asked ? 'visible' : 'hidden' }}
          >
            Як отримати: {item.description}
          </p>
        </div>
      </div>
    </li>
  );
}
