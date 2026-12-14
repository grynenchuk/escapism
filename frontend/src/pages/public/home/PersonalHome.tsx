import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  Feather,
  LibraryBig,
  UsersRound,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import type { Me } from '@/features/auth/session';

import './personal-home.css';

const LITERARY_HOME = 'https://escapism.top/';
const SCENARIO_KEY = 'escapism:home-scenario';

const SCENARIOS = [
  {
    id: 'read',
    label: 'Читати',
    detail: 'відкривати нові тексти',
    href: `${LITERARY_HOME}?section=home`,
  },
  {
    id: 'write',
    label: 'Писати',
    detail: 'ділитися власним',
    href: `${LITERARY_HOME}?section=feed`,
  },
  {
    id: 'explore',
    label: 'Досліджувати',
    detail: 'знаходити авторів і події',
    href: `${LITERARY_HOME}?section=discover`,
  },
  {
    id: 'community',
    label: 'Спілкуватися',
    detail: 'бути серед своїх',
    href: `${LITERARY_HOME}?section=mycommunities`,
  },
] as const;

type Scenario = (typeof SCENARIOS)[number]['id'];

function readScenario(userId: string): Scenario | null {
  try {
    const stored = localStorage.getItem(`${SCENARIO_KEY}:${userId}`);
    return SCENARIOS.find((item) => item.id === stored)?.id ?? null;
  } catch {
    return null;
  }
}

export function PersonalHome({ person }: { person: Me }) {
  const [scenario, setScenario] = useState<Scenario | null>(() => readScenario(person.id));
  const [choosing, setChoosing] = useState(() => !readScenario(person.id));
  const selected = SCENARIOS.find((item) => item.id === scenario) ?? SCENARIOS[0];

  function choose(value: Scenario | null) {
    setScenario(value);
    setChoosing(false);
    try {
      if (value) localStorage.setItem(`${SCENARIO_KEY}:${person.id}`, value);
      else localStorage.removeItem(`${SCENARIO_KEY}:${person.id}`);
    } catch {
      // The choice still applies for this visit if browser storage is unavailable.
    }
  }

  return (
    <div className="personal-home">
      <section className="personal-home-hero" aria-labelledby="personal-home-title">
        <div className="personal-home-copy">
          <p className="personal-home-kicker">ТВІЙ ЛІТЕРАТУРНИЙ ПРОСТІР</p>
          <p className="personal-home-greeting">Раді бачити тебе, {person.alias}.</p>
          <h1 id="personal-home-title">
            Історії, до яких
            <br />
            <em>хочеться повертатись.</em>
          </h1>
          <p className="personal-home-lead">
            Обери, куди рушити сьогодні: до нового тексту, власного письма чи розмови з людьми, яким
            близька література.
          </p>
          {scenario ? (
            <a
              className="personal-home-primary"
              href={selected.href}
              target="_blank"
              rel="noreferrer"
            >
              До чинного Escapism: {selected.label.toLocaleLowerCase('uk-UA')}
              <ArrowUpRight aria-hidden="true" size={17} />
            </a>
          ) : (
            <button
              className="personal-home-primary"
              type="button"
              onClick={() => {
                setChoosing(true);
              }}
            >
              Обрати напрям
              <ArrowUpRight aria-hidden="true" size={17} />
            </button>
          )}
        </div>
        <aside className="personal-home-intention" aria-label="Твій намір на сьогодні">
          <span className="personal-home-ornament" aria-hidden="true">
            Е
          </span>
          <p className="personal-home-kicker">ТВІЙ НАПРЯМ</p>
          {scenario ? (
            <>
              <strong>{selected.label}</strong>
              <span>{selected.detail}</span>
              <button
                type="button"
                onClick={() => {
                  setChoosing(true);
                }}
              >
                Змінити намір
              </button>
            </>
          ) : (
            <>
              <strong>Почни з того, що відгукується.</strong>
              <span>Цей вибір налаштує швидкий перехід до літературного простору.</span>
              <button
                type="button"
                onClick={() => {
                  setChoosing(true);
                }}
              >
                Обрати напрям
              </button>
            </>
          )}
        </aside>
      </section>

      {choosing && (
        <section className="personal-home-setup" aria-labelledby="home-setup-title">
          <div>
            <p className="personal-home-kicker">НАЛАШТУЙ СВІЙ ПРОСТІР</p>
            <h2 id="home-setup-title">Що тобі ближче зараз?</h2>
            <p>
              Це короткий вибір для швидкого переходу. Він збережеться у цьому браузері, і його
              можна змінити будь-коли.
            </p>
          </div>
          <div className="personal-home-scenarios">
            {SCENARIOS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  choose(item.id);
                }}
              >
                <span>{item.label}</span>
                <small>{item.detail}</small>
                <ArrowUpRight aria-hidden="true" size={16} />
              </button>
            ))}
          </div>
          <button
            className="personal-home-skip"
            type="button"
            onClick={() => {
              choose(null);
            }}
          >
            Пропустити — я ще визначаюсь
          </button>
        </section>
      )}

      <section className="personal-home-discover" aria-labelledby="personal-discover-title">
        <div className="personal-home-section-heading">
          <div>
            <p className="personal-home-kicker">ЛІТЕРАТУРНІ ВІДЛУННЯ</p>
            <h2 id="personal-discover-title">Почни з одного відкриття.</h2>
          </div>
          <p>
            Читання, автори й спільноти ще не підключені до нової платформи. Поки що ці переходи
            ведуть до чинного Escapism.
          </p>
        </div>
        <div className="personal-home-paths">
          <a href={`${LITERARY_HOME}?section=home`} target="_blank" rel="noreferrer">
            <BookOpen aria-hidden="true" />
            <span>
              <strong>Читати</strong>
              <small>Твори й нові голоси</small>
            </span>
            <ArrowUpRight aria-hidden="true" />
          </a>
          <a href={`${LITERARY_HOME}?section=discover`} target="_blank" rel="noreferrer">
            <UsersRound aria-hidden="true" />
            <span>
              <strong>Знайти автора</strong>
              <small>Літературні голоси</small>
            </span>
            <ArrowUpRight aria-hidden="true" />
          </a>
          <a href={`${LITERARY_HOME}?section=mycommunities`} target="_blank" rel="noreferrer">
            <Feather aria-hidden="true" />
            <span>
              <strong>Приєднатись до розмови</strong>
              <small>Спільноти й обговорення</small>
            </span>
            <ArrowUpRight aria-hidden="true" />
          </a>
          <a href={`${LITERARY_HOME}?section=allevents`} target="_blank" rel="noreferrer">
            <ArrowDownRight aria-hidden="true" />
            <span>
              <strong>Зазирнути на подію</strong>
              <small>Зустрічі й конкурси</small>
            </span>
            <ArrowUpRight aria-hidden="true" />
          </a>
        </div>
      </section>

      <section className="personal-home-lower" aria-label="Архів і творча майстерня">
        <article className="personal-home-archive">
          <LibraryBig aria-hidden="true" />
          <p className="personal-home-kicker">ОСОБИСТИЙ АРХІВ</p>
          <h2>Збережи місце для повернення.</h2>
          <p>Збережені тексти й бібліотека поки живуть у чинному Escapism.</p>
          <a href={`${LITERARY_HOME}?section=shelf`} target="_blank" rel="noreferrer">
            Відкрити збережене <ArrowUpRight aria-hidden="true" size={16} />
          </a>
        </article>
        <article className="personal-home-workshop">
          <Feather aria-hidden="true" />
          <p className="personal-home-kicker">ТВОЯ МАЙСТЕРНЯ</p>
          <h2>Є рядок, якому час вийти у світ?</h2>
          <p>Створення творів і робота з чернетками ще не підключені до нової платформи.</p>
          <a href={`${LITERARY_HOME}?section=feed`} target="_blank" rel="noreferrer">
            Написати на escapism.top <ArrowUpRight aria-hidden="true" size={16} />
          </a>
        </article>
      </section>

      <div className="personal-home-account">
        <span>
          Ти увійшов(-ла) до Escapism як <strong>{person.alias}</strong>.
        </span>
        <Link to="/account">Налаштування профілю</Link>
      </div>

      <nav className="personal-home-mobile-nav" aria-label="Швидкі переходи">
        <a href={`${LITERARY_HOME}?section=home`} target="_blank" rel="noreferrer">
          <BookOpen aria-hidden="true" />
          <span>Читати</span>
        </a>
        <a href={`${LITERARY_HOME}?section=feed`} target="_blank" rel="noreferrer">
          <Feather aria-hidden="true" />
          <span>Писати</span>
        </a>
        <a href={`${LITERARY_HOME}?section=shelf`} target="_blank" rel="noreferrer">
          <LibraryBig aria-hidden="true" />
          <span>Архів</span>
        </a>
        <Link to="/account">
          <UsersRound aria-hidden="true" />
          <span>Профіль</span>
        </Link>
      </nav>
    </div>
  );
}
