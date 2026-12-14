import './community.css';

import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  Check,
  Feather,
  Flame,
  MapPin,
  MessagesSquare,
  Plus,
  Sparkles,
  UsersRound,
} from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Link } from 'react-router';

import { Avatar, hue } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { useReveal } from '@/shared/motion/useReveal';

/*
 * Communities, discussions and events are not in the new API yet. Authors come from the catalogue;
 * everything else is a sample, marked as such. Joining is remembered on this device only.
 */

const CLUBS = [
  {
    id: 'cafe',
    name: 'Літературна кав’ярня',
    about: 'Розмови про прочитане за чашкою кави',
    members: 128,
    tag: 'Читання',
  },
  {
    id: 'verse',
    name: 'Клуб верлібру',
    about: 'Поезія без рими, але з серцем',
    members: 64,
    tag: 'Поезія',
  },
  {
    id: 'prose',
    name: 'Майстерня прози',
    about: 'Розбираємо тексти одне одного чесно й дбайливо',
    members: 92,
    tag: 'Проза',
  },
  {
    id: 'fantasy',
    name: 'Світотворці',
    about: 'Фентезі, міфи й вигадані мапи',
    members: 77,
    tag: 'Фентезі',
  },
];

const TOPICS = [
  {
    title: 'Що читаємо взимку? Ваші списки',
    club: 'Літературна кав’ярня',
    replies: 42,
    hot: true,
    who: 'Ірина Сад',
  },
  {
    title: 'Як не кинути роман на третьому розділі',
    club: 'Майстерня прози',
    replies: 31,
    hot: true,
    who: 'Остап Лист',
  },
  {
    title: 'Сучасна поезія: хто ваш відкриття року?',
    club: 'Клуб верлібру',
    replies: 18,
    who: 'Тарас Бук',
  },
  {
    title: 'Мапа світу: малюєте до чи після тексту?',
    club: 'Світотворці',
    replies: 12,
    who: 'Марта Вітер',
  },
];

const EVENTS = [
  { day: '18', month: 'груд', title: 'Вечір верлібру онлайн', place: 'Онлайн · 19:00' },
  { day: '21', month: 'груд', title: 'Зимові читання в Києві', place: 'Дім культури · 17:00' },
  {
    day: '27',
    month: 'груд',
    title: 'Новорічний марафон мініатюр',
    place: 'Escapism · увесь день',
  },
];

const JOIN_KEY = 'escapism.joined-clubs';

export function CommunityPage() {
  const [joined, setJoined] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(JOIN_KEY) ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const catalogue = useQuery({
    queryKey: ['catalogue', 'latest'],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { limit: 12 } } })),
  });
  const authors = [
    ...new Map(
      (catalogue.data?.items ?? []).map((work) => [work.author.slug, work.author]),
    ).values(),
  ];
  const page = useReveal<HTMLDivElement>([authors.length]);

  const toggle = (id: string) => {
    const next = joined.includes(id) ? joined.filter((value) => value !== id) : [...joined, id];
    setJoined(next);
    localStorage.setItem(JOIN_KEY, JSON.stringify(next));
  };

  return (
    <div ref={page} className="cm">
      <section className="cm-hero">
        <span className="cm-orbit" aria-hidden="true">
          {CLUBS.map((club, at) => (
            <span key={club.id} style={{ '--i': at, '--h': hue(club.name) } as CSSProperties}>
              {club.name[0]}
            </span>
          ))}
        </span>
        <p className="cm-kicker">
          <UsersRound aria-hidden="true" size={15} /> Спільнота
        </p>
        <h1>
          Читати разом — <em>тепліше.</em>
        </h1>
        <p className="cm-lead">
          Клуби за інтересами, обговорення й літературні вечори. Знаходь своїх людей.
        </p>
        <p className="cm-sample">Попередній перегляд · спільноти переносимо зі старого Escapism</p>
      </section>

      <section aria-labelledby="clubs-title" data-reveal>
        <header className="cm-head">
          <h2 id="clubs-title">Спільноти</h2>
          <button type="button" className="cm-ghost" disabled>
            <Plus aria-hidden="true" size={15} /> Створити
          </button>
        </header>
        <ul className="cm-clubs">
          {CLUBS.map((club, at) => {
            const isIn = joined.includes(club.id);
            return (
              <li key={club.id} style={{ '--h': hue(club.name), '--i': at } as CSSProperties}>
                <span className="cm-club-art" aria-hidden="true">
                  {club.name[0]}
                </span>
                <span className="cm-club-tag">{club.tag}</span>
                <strong>{club.name}</strong>
                <small>{club.about}</small>
                <span className="cm-club-foot">
                  <span>
                    <UsersRound aria-hidden="true" size={14} /> {club.members + (isIn ? 1 : 0)}
                  </span>
                  <button
                    type="button"
                    className={isIn ? 'is-in' : ''}
                    aria-pressed={isIn}
                    onClick={() => {
                      toggle(club.id);
                    }}
                  >
                    {isIn ? (
                      <>
                        <Check aria-hidden="true" size={14} /> Ти тут
                      </>
                    ) : (
                      'Приєднатися'
                    )}
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="cm-grid">
        <section className="cm-panel" aria-labelledby="topics-title" data-reveal>
          <header className="cm-head">
            <h2 id="topics-title">
              <MessagesSquare aria-hidden="true" size={18} /> Обговорення
            </h2>
          </header>
          <ul className="cm-topics">
            {TOPICS.map((topic) => (
              <li key={topic.title}>
                <Avatar name={topic.who} size="sm" />
                <span>
                  <strong>
                    {topic.hot ? <Flame aria-hidden="true" size={14} className="cm-hot" /> : null}
                    {topic.title}
                  </strong>
                  <small>
                    {topic.who} · {topic.club}
                  </small>
                </span>
                <span className="cm-replies">{topic.replies}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="cm-panel" aria-labelledby="events-title" data-reveal>
          <header className="cm-head">
            <h2 id="events-title">
              <CalendarDays aria-hidden="true" size={18} /> Події
            </h2>
          </header>
          <ul className="cm-events">
            {EVENTS.map((event) => (
              <li key={event.title}>
                <span className="cm-date">
                  <strong>{event.day}</strong>
                  <small>{event.month}</small>
                </span>
                <span>
                  <strong>{event.title}</strong>
                  <small>
                    <MapPin aria-hidden="true" size={12} /> {event.place}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {authors.length ? (
        <section className="cm-panel" aria-labelledby="authors-title" data-reveal>
          <header className="cm-head">
            <h2 id="authors-title">
              <Feather aria-hidden="true" size={18} /> Автори Escapism
            </h2>
            <Link to="/read" className="cm-ghost">
              <Sparkles aria-hidden="true" size={15} /> Усі твори
            </Link>
          </header>
          <ul className="cm-authors">
            {authors.map((author, at) => (
              <li key={author.slug} style={{ '--i': at } as CSSProperties}>
                <Link to={`/authors/${author.slug}`}>
                  <Avatar name={author.alias} size="lg" />
                  <span>{author.alias}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
