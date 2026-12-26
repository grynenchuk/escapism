import { Check, Lock, Star } from 'lucide-react';

import { Amount } from '@/features/economy/Spark';

import { CATEGORIES, day, holders, ICONS, number, RARITY } from './labels';
import { ProgressBars } from './ProgressBars';
import type { Achievement } from './types';

/** One achievement. `ladder`: every step of its series, shown as levels under the card. */
export function AchievementCard({
  item,
  ladder = [],
}: {
  item: Achievement;
  ladder?: Achievement[];
}) {
  const Icon = ICONS[item.icon] ?? Star;
  const earned = item.earned_at !== null;
  const share = holders(item.share);
  return (
    <li className="hn-card" data-rarity={item.rarity} data-earned={earned}>
      <span className="hn-badge" aria-hidden="true">
        <Icon size={24} />
      </span>
      <div className="hn-card-text">
        <p className="hn-kicker">
          {CATEGORIES[item.category] ?? item.category}
          {item.rarity === 'common' ? null : ` · ${RARITY[item.rarity]}`}
        </p>
        <h4>{item.title}</h4>
        {item.meaning ? <p>{item.meaning}</p> : null}
        <p className="hn-quiet">Як отримати: {item.description}</p>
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
    </li>
  );
}
