import { Lock, Star } from 'lucide-react';

import { CATEGORIES, day, ICONS, RARITY } from './labels';
import { ProgressBars } from './ProgressBars';
import type { Achievement } from './types';

export function AchievementCard({ item }: { item: Achievement }) {
  const Icon = ICONS[item.icon] ?? Star;
  const earned = item.earned_at !== null;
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
        {item.earned_at ? (
          <p className="hn-date">Отримано {day(item.earned_at)}</p>
        ) : (
          <>
            <ProgressBars name={item.title} steps={item.progress} />
            <p className="hn-date">
              <Lock aria-hidden="true" size={13} /> Ще попереду
            </p>
          </>
        )}
      </div>
    </li>
  );
}
