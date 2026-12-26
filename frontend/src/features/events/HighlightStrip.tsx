import './highlights.css';

import { Sparkles } from 'lucide-react';
import { Link } from 'react-router';

import { Cover } from '@/shared/components/Cover';

import { headingOf, periodOf, useHighlights } from './highlights';
import { place } from './labels';
import { formatWhen } from './time';

/** The events of the day, the week and other periods. Takes no place when there are none. */
export function HighlightStrip() {
  const items = useHighlights().data ?? [];
  if (!items.length) return null;
  return (
    <ul className="ev-highlights" aria-label="Обрані події">
      {items.map((item) => (
        <li key={item.id} className="ev-highlight">
          <Cover
            src={item.event.cover_url}
            name={item.event.title}
            className="ev-highlight-cover"
          />
          <div className="ev-highlight-text">
            <p className="ev-highlight-kind">
              <Sparkles aria-hidden="true" size={15} /> {headingOf(item)}
              {item.kind === 'day' ? null : <span> · {periodOf(item)}</span>}
            </p>
            <h2>
              <Link to={`/events/${item.event.slug}`}>{item.event.title}</Link>
            </h2>
            {item.note ? <p className="ev-highlight-note">{item.note}</p> : null}
            <p className="text-sm text-quiet">
              {formatWhen(item.event.starts_at, item.event.ends_at, item.event.timezone)} ·{' '}
              {place(item.event)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
