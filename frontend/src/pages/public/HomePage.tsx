import './home/home.css';

import { ArrowDown, ArrowUpRight } from 'lucide-react';
import { type CSSProperties, type PointerEvent, type ReactNode, useRef } from 'react';
import { Link, Navigate } from 'react-router';

import { useMe } from '@/features/auth/session';
import { TopAuthorsBlock } from '@/features/authors/TopAuthors';
import { ContestBlock } from '@/features/contests/ContestBlock';
import { SpotlightBlock } from '@/features/spotlight/SpotlightBlock';
import { PenLine } from '@/shared/components/Ink';
import { SheetRow } from '@/shared/components/Sheet';

import { LiveSheet } from './home/LiveSheet';
import { MoodPicker } from './home/MoodPicker';
import { useInView } from '@/shared/motion';
import { HOME_TITLE } from '@/shared/seo/titles';
import { FindVignette, ReadVignette, WriteVignette } from './home/Vignettes';

const LEGACY_SITE = 'https://escapism.top';

// The directions of the current site, in its own words.
const DIRECTIONS = [
  'Поезія',
  'Проза',
  'Есеїстика',
  'Літературна критика',
  'Фанфіки',
  'Драматургія',
  'Переклад',
  'Книжкові блоги',
];

// A few of the genres within those directions, for the second, outlined row.
const GENRES = [
  'Лірика',
  'Фентезі',
  'Вільний вірш',
  'Детектив',
  'Хоку',
  'Особисте есе',
  'Історична проза',
  'Рецензія',
  'Горор',
  'Комедія',
];

const PROMISES: { title: string; mark: string; text: string; picture: () => ReactNode }[] = [
  {
    title: 'Читай без шуму',
    mark: 'без шуму',
    text: 'Рівний аркуш, твій улюблений шрифт і закладка там, де ти зупинився, — на телефоні й за комп’ютером.',
    picture: ReadVignette,
  },
  {
    title: 'Пиши, а редакція підкаже',
    mark: 'підкаже',
    text: 'Чернетки, розділи й версії в одному місці. Уважні редактори читають і допомагають тексту стати сильнішим.',
    picture: WriteVignette,
  },
  {
    title: 'Знаходь своїх',
    mark: 'своїх',
    text: 'Підписки на авторів, власні добірки й розмови під творами з людьми, яким справді не байдуже.',
    picture: FindVignette,
  },
];

function today(): string {
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' }).format(new Date());
}

export function HomePage() {
  const person = useMe();
  const hero = useRef<HTMLElement>(null);
  const { ref: tickerRef, shown: tickerShown } = useInView<HTMLDivElement>();

  if (person.data) return <Navigate to="/reader" replace />;

  // The notebook grid follows the pointer: a hand lamp over the page.
  const light = (event: PointerEvent<HTMLElement>) => {
    const element = hero.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    element.style.setProperty('--x', `${String(event.clientX - box.left)}px`);
    element.style.setProperty('--y', `${String(event.clientY - box.top)}px`);
    // From -1 to 1 across the hero, for the slow drift of the large quotation mark.
    element.style.setProperty('--px', ((event.clientX - box.left) / box.width - 0.5).toFixed(3));
    element.style.setProperty('--py', ((event.clientY - box.top) / box.height - 0.5).toFixed(3));
    element.dataset['lit'] = 'true';
  };

  return (
    <div className="home">
      <section
        ref={hero}
        className="home-hero"
        onPointerMove={light}
        onPointerLeave={() => {
          if (hero.current) delete hero.current.dataset['lit'];
        }}
      >
        <div aria-hidden="true" className="home-grid" />
        <div aria-hidden="true" className="home-glyph">
          <span>«</span>
        </div>
        <SheetRow
          note={
            <span className="home-hero-note">
              <span className="home-note-number">№ 1</span>
              <span className="block">{today()}</span>
            </span>
          }
        >
          <p
            className="home-rise text-sm font-medium tracking-[0.18em] text-margin uppercase"
            style={delay(0)}
          >
            Літературний простір
          </p>
          <title>{HOME_TITLE}</title>
          {/* Named outright: some readers drop the spaces between separately animated words. */}
          <h1
            aria-label="Час виходити з буденності"
            className="home-title mt-4 text-title font-medium lg:mt-6"
          >
            {['Час', 'виходити', 'з'].map((word, at) => (
              <span key={word}>
                <span className="home-word" style={delay(at + 1)}>
                  {word}
                </span>{' '}
              </span>
            ))}
            <span className="home-word" style={delay(4)}>
              <PenMark drawn>буденності</PenMark>
            </span>
          </h1>
          <p
            className="home-rise mt-6 max-w-[36rem] font-reading text-reading text-quiet lg:mt-8"
            style={delay(9)}
          >
            Місце, де українські автори пишуть, а читачі знаходять тексти, від яких не відірватися.
            Без гонитви за переглядами — лише слово, аркуш і ти.
          </p>
          <HeroActions />
        </SheetRow>
      </section>

      <div
        ref={tickerRef}
        aria-hidden="true"
        className={`home-ticker ${tickerShown ? 'is-shown' : ''}`}
      >
        <TickerRow label="Напрями" items={DIRECTIONS} />
        <TickerRow label="Жанри" items={GENRES} reverse />
      </div>

      <ContestBlock className="mx-auto w-full max-w-(--page-wide) px-4 py-12 sm:px-8" />

      <MoodPicker />

      <LiveSheet />

      <SpotlightBlock className="mx-auto w-full max-w-(--page-wide) px-4 pt-12 sm:px-8" />

      <TopAuthorsBlock className="mx-auto w-full max-w-(--page-wide) px-4 py-12 sm:px-8" />

      <Promises />

      <FinalWord />
    </div>
  );
}

/** A visitor is offered the two ways in first; someone signed in, their own page. */
function HeroActions() {
  return (
    <div className="home-rise mt-8" style={delay(11)}>
      <div className="flex flex-wrap gap-3">
        <Link to="/register" className="home-cta home-cta-primary home-cta-beckon">
          Зареєструватися
        </Link>
        <Link to="/sign-in" className="home-cta home-cta-secondary">
          Увійти
        </Link>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm font-medium">
        <Link to="/read" className="home-cta home-cta-text">
          Почати читати
          <ArrowDown aria-hidden="true" className="size-4" />
        </Link>
        <Link to="/publish" className="home-cta home-cta-text">
          Опублікувати свій твір
        </Link>
        <a href={LEGACY_SITE} className="home-cta home-cta-text">
          Чинний Escapism
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </a>
      </div>
    </div>
  );
}

function TickerRow({
  label,
  items,
  reverse = false,
}: {
  label: string;
  items: string[];
  reverse?: boolean;
}) {
  return (
    <div className={`home-ticker-row ${reverse ? 'home-ticker-reverse' : ''}`}>
      <span className="home-ticker-label">{label}</span>
      <div className="home-ticker-group">
        {items.map((item) => (
          <span key={item} className="home-ticker-item">
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

function delay(step: number): CSSProperties {
  return { '--step': step } as CSSProperties;
}

function Promises() {
  return (
    <section aria-labelledby="promises-title" className="home-promises">
      <SheetRow note={<span className="home-note-number">Зміст</span>}>
        <h2 id="promises-title" className="text-heading font-medium">
          Що на тебе чекає
        </h2>
      </SheetRow>
      <ol className="mt-8 lg:mt-12">
        {PROMISES.map((promise, at) => (
          <Promise key={promise.title} number={at + 1} {...promise} />
        ))}
      </ol>
    </section>
  );
}

function Promise({
  number,
  title,
  mark,
  text,
  picture: Picture,
}: {
  number: number;
  title: string;
  mark: string;
  text: string;
  picture: () => ReactNode;
}) {
  const { ref, shown } = useInView<HTMLLIElement>();
  const at = title.lastIndexOf(mark);
  return (
    <li ref={ref} className={`home-promise reveal ${shown ? 'is-shown' : ''}`}>
      <SheetRow
        note={<span className="home-promise-number">{String(number).padStart(2, '0')}</span>}
      >
        <div className="home-promise-body">
          <div>
            <h3 className="font-display text-[1.75rem] leading-tight font-medium sm:text-[2.25rem]">
              {title.slice(0, at)}
              <PenMark>{mark}</PenMark>
            </h3>
            <p className="mt-3 max-w-[34rem] text-quiet">{text}</p>
          </div>
          <Picture />
        </div>
      </SheetRow>
    </li>
  );
}

/** An editor's red-pen underline, drawn when its line scrolls into view. */
function PenMark({ children, drawn = false }: { children: ReactNode; drawn?: boolean }) {
  return (
    <span className={`home-pen ${drawn ? 'home-pen-now' : ''}`}>
      {children}
      <PenLine />
    </span>
  );
}

function FinalWord() {
  const { ref, shown } = useInView<HTMLElement>();
  return (
    <section
      ref={ref}
      aria-labelledby="final-title"
      className={`home-final ${shown ? 'is-shown' : ''}`}
    >
      <div aria-hidden="true" className="home-final-grid" />
      <SheetRow note={<span className="home-note-number">Скоро</span>}>
        <h2
          id="final-title"
          aria-label="Кожна історія починається з чистого аркуша."
          className="home-final-title font-display font-medium"
        >
          {['Кожна', 'історія', 'починається', 'з'].map((word, at) => (
            <span key={word}>
              <span className="home-final-word" style={delay(at)}>
                {word}
              </span>{' '}
            </span>
          ))}
          <span className="home-final-word" style={delay(4)}>
            <PenMark>чистого аркуша</PenMark>.
          </span>
        </h2>
        <p className="mt-5 max-w-[34rem] text-quiet">
          Нова версія Escapism ще пишеться. Поки що всі твори, автори й розмови живуть на чинному
          сайті.
        </p>
        <a href={LEGACY_SITE} className="home-cta home-cta-primary home-cta-ink mt-8">
          Перейти на escapism.top
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </a>
      </SheetRow>
    </section>
  );
}
