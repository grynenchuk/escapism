import { isCreator } from './CreatorMark';
import { day } from './labels';
import type { UserTitle } from './types';

export function TitlesSection({
  titles,
  mine,
  busy,
  onChoose,
}: {
  titles: UserTitle[];
  mine: boolean;
  busy: boolean;
  onChoose: (id: string) => void;
}) {
  if (!titles.length) return null;
  const main = titles.find((t) => t.primary) ?? titles.find((t) => t.active);
  return (
    <section aria-labelledby="hn-titles">
      <h3 id="hn-titles">Титули</h3>
      <ul className="hn-titles">
        {titles.map((title) => (
          <li
            key={title.id}
            data-main={title === main}
            data-active={title.active}
            data-creator={isCreator(title)}
          >
            <strong>{title.name}</strong>
            <span className="hn-quiet">{title.description}</span>
            <span className="hn-date">
              з {day(title.granted_at)}
              {title.expires_at
                ? ` ${title.active ? 'до' : '— завершився'} ${day(title.expires_at)}`
                : ''}
            </span>
            {title === main ? (
              <span className="hn-kicker">Основний</span>
            ) : mine && title.active ? (
              <button
                type="button"
                className="hn-more"
                disabled={busy}
                aria-label={`Зробити основним: ${title.name}`}
                onClick={() => {
                  onChoose(title.id);
                }}
              >
                Зробити основним
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
