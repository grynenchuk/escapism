import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { BookOpen, Check, Trash2, Wand2 } from 'lucide-react';
import { type CSSProperties, type ReactNode, useState } from 'react';

import { useMe } from '@/features/auth/session';
import { Spark } from '@/features/economy/Spark';
import { hue } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { SearchField } from '@/shared/components/SearchField';
import { coverImage } from '@/shared/lib/coverImage';
import { searchTerm } from '@/shared/lib/search';

import type { Story } from './api';
import { StoryFrame } from './StoryFrame';
import type { StoryWork } from './StoryStage';
import { BACKGROUNDS, FRAMES, SPECIAL_BACKGROUNDS } from './textStyle';
import type { useStoryThings } from './things';

/** A panel over the foot of the story on a phone, beside the story on a computer. */
export function Panel({
  title,
  onRemove,
  onClose,
  children,
}: {
  title: string;
  /** Given when there is something to take off the story. */
  onRemove?: (() => void) | undefined;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <section className="st-panel" aria-label={title}>
      <header>
        <h3>{title}</h3>
        {onRemove ? (
          <button type="button" className="st-quiet" onClick={onRemove}>
            <Trash2 aria-hidden="true" size={17} /> Прибрати
          </button>
        ) : null}
        <button type="button" className="st-round" aria-label="Готово" onClick={onClose}>
          <Check aria-hidden="true" size={20} />
        </button>
      </header>
      {children}
    </section>
  );
}

/**
 * The background and the frame. What the shop sells stands beside the free, with its price: it may be tried
 * on the story at once, and is paid for only to publish.
 */
export function LookPanel({
  background,
  frame,
  photo,
  things,
  onPick,
}: {
  background: Story['background'];
  frame: Story['frame'];
  /** Behind a photo stands the photo itself, out of focus. */
  photo: boolean;
  things: ReturnType<typeof useStoryThings>;
  onPick: (patch: { background?: Story['background']; frame?: Story['frame'] }) => void;
}) {
  const cost = (part: 'background' | 'frame', look: string) => {
    const item = things.find(part, look);
    return item && !item.owned ? <Price value={item.price} /> : null;
  };
  return (
    <div className="st-look">
      {photo ? null : (
        <div className="st-swatches" role="group" aria-label="Тло історії">
          {[
            ...BACKGROUNDS,
            ...SPECIAL_BACKGROUNDS.filter(([id]) => things.find('background', id)),
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={background === id}
              onClick={() => {
                onPick({ background: id });
              }}
            >
              <i className={`is-${id}`} />
              {label}
              {cost('background', id)}
            </button>
          ))}
        </div>
      )}
      <h4>Рамка</h4>
      <div className="st-swatches" role="group" aria-label="Рамка історії">
        {[['', 'Звичайна'] as const, ...FRAMES.filter(([id]) => things.find('frame', id))].map(
          ([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={frame === id}
              onClick={() => {
                onPick({ frame: id });
              }}
            >
              <i className={`is-${background}`}>
                <StoryFrame frame={id} />
              </i>
              {label}
              {cost('frame', id)}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

/** The price of a thing not yet bought. */
export function Price({ value }: { value: number }) {
  return (
    <small className="st-price">
      <Spark size={13} /> <span className="sr-only">Ціна, Іскорок: </span>
      {value}
    </small>
  );
}

export function CardPanel({ onCentre }: { onCentre: () => void }) {
  return (
    <div className="st-fields">
      <p>Тягни картку пальцем, двома — збільшуй і нахиляй. Поверх неї можна писати.</p>
      <button type="button" className="st-glass" onClick={onCentre}>
        <Wand2 aria-hidden="true" size={18} /> Повернути на місце
      </button>
    </div>
  );
}

export function LinkPanel({
  link,
  wrong,
  onChange,
}: {
  link: NonNullable<Story['link']>;
  wrong: boolean;
  onChange: (link: NonNullable<Story['link']>) => void;
}) {
  return (
    <div className="st-fields">
      <input
        aria-label="Адреса посилання"
        placeholder="https://…"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        maxLength={500}
        value={link.url}
        onChange={(event) => {
          onChange({ ...link, url: event.target.value });
        }}
      />
      <input
        aria-label="Підпис кнопки"
        placeholder="Підпис кнопки (необов’язково)"
        maxLength={40}
        value={link.label}
        onChange={(event) => {
          onChange({ ...link, label: event.target.value });
        }}
      />
      {wrong ? (
        <p className="st-error" role="alert">
          Це не схоже на адресу вебсторінки.
        </p>
      ) : null}
    </div>
  );
}

export function CaptionPanel({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="st-fields">
      <textarea
        aria-label="Підпис"
        placeholder="Кілька слів під світлиною чи твором…"
        rows={3}
        maxLength={240}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <small>{value.length} / 240</small>
    </div>
  );
}

/** Before anything is typed one's own works are offered: those are shared most. */
export function WorkPanel({
  work,
  onPick,
}: {
  work: StoryWork | null;
  onPick: (work: StoryWork) => void;
}) {
  const me = useMe().data;
  const [q, setQ] = useState('');
  const asked = searchTerm(q) !== '';
  const own = useQuery({
    queryKey: ['author', me?.slug, 'story-picker'],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/authors/{slug}', {
          params: { path: { slug: me?.slug ?? '' }, query: { limit: 12 } },
        }),
      ),
    enabled: Boolean(me?.slug),
    retry: false,
  });
  const found = useQuery({
    queryKey: ['catalogue', 'story-picker', q.trim()],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works', { params: { query: { q: q.trim(), limit: 12 } } })),
    placeholderData: keepPreviousData,
    enabled: asked,
  });
  const works: StoryWork[] | undefined = asked ? found.data?.items : own.data?.works.items;
  return (
    <div className="st-picker">
      <SearchField label="Знайти твір" placeholder="Назва або автор" value={q} onChange={setQ} />
      {works?.length ? (
        <ul aria-label={asked ? 'Знайдені твори' : 'Твої твори'}>
          {works.map((item) => (
            <li key={item.slug}>
              <button
                type="button"
                aria-pressed={work?.slug === item.slug}
                onClick={() => {
                  onPick(item);
                }}
              >
                <i
                  style={{ '--h': hue(item.title), ...coverImage(item.cover_url) } as CSSProperties}
                >
                  {item.cover_url ? null : <BookOpen aria-hidden="true" size={16} />}
                </i>
                <span>
                  <strong>{item.title}</strong>
                  <small>{item.author.alias}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="st-note" role="status">
          {(asked ? found : own).isLoading
            ? 'Гортаємо сторінки…'
            : asked
              ? found.isError
                ? 'Пошук не вдався. Спробуй ще раз.'
                : 'Нічого не знайшли.'
              : 'Знайди опублікований твір за назвою або автором.'}
        </p>
      )}
    </div>
  );
}
