import { Check, Heart, Moon, Sun } from 'lucide-react';

/*
 * Small moving pictures of what each promise means. They are decoration: the text beside them says the same
 * thing, so they are hidden from screen readers. Each plays when it scrolls into view and rests on its last
 * frame, which is also what people who ask for reduced motion see.
 */

/** Reading: a page that turns dark and light, a bookmark, and how far you have read. */
export function ReadVignette() {
  return (
    <div aria-hidden="true" className="vg vg-read">
      <div className="vg-read-page">
        <span className="vg-read-ribbon" />
        <p className="vg-read-chapter">Розділ третій</p>
        <p className="vg-read-text font-reading">
          Ніч стояла тиха, мов недописаний рядок. Вона розгорнула книжку саме там, де зупинилася
          вчора, і світ навколо стишився.
        </p>
        <div className="vg-read-bar">
          <span />
        </div>
        <p className="vg-read-meta">
          <span>38%</span>
          <span>ще 6 хвилин</span>
        </p>
      </div>
      <div className="vg-read-switch">
        <Sun className="size-4" />
        <Moon className="size-4" />
      </div>
    </div>
  );
}

/** Writing: an editor strikes a weak word, suggests a stronger one, and the work goes to print. */
export function WriteVignette() {
  return (
    <div aria-hidden="true" className="vg vg-write">
      <div className="vg-write-page font-reading">
        <p>
          Ніч була <span className="vg-strike">дуже темна</span>{' '}
          <span className="vg-fix">чорнильна</span>, і місто писало себе ліхтарями.
        </p>
        <p className="vg-skeleton">
          <span />
          <span />
          <span />
        </p>
      </div>
      <p className="vg-write-note">
        <span>Редакція</span>
        Сильніше — і без «дуже».
      </p>
      <ol className="vg-steps">
        <li>Чернетка</li>
        <li>На розгляді</li>
        <li>
          <Check className="size-3.5" />
          Опубліковано
        </li>
      </ol>
    </div>
  );
}

const READERS = ['М', 'А', 'Т', 'О', 'Л'];

/** Finding your people: readers gather around an author, and one more joins. */
export function FindVignette() {
  return (
    <div aria-hidden="true" className="vg vg-find">
      <div className="vg-find-card">
        <p className="vg-find-label">Нова авторка</p>
        <div className="vg-avatars">
          {READERS.map((letter, at) => (
            <span key={letter} className={`vg-avatar vg-avatar-${String(at)}`}>
              {letter}
            </span>
          ))}
        </div>
        <p className="vg-find-count">
          <span className="vg-swap">
            <span>127</span>
            <span>128</span>
          </span>{' '}
          читачів
        </p>
        <span className="vg-follow">
          <span className="vg-swap">
            <span>Читати авторку</span>
            <span>
              <Check className="size-4" /> Ти читаєш
            </span>
          </span>
        </span>
      </div>
      {[0, 1, 2].map((at) => (
        <Heart key={at} className={`vg-heart vg-heart-${String(at)}`} />
      ))}
    </div>
  );
}
