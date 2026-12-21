import { Award as Medal, ChevronLeft, ChevronRight, FileText, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router';

import { AwardCard } from './AwardCard';
import { AWARD_KINDS, day } from './labels';
import type { Award } from './types';

/**
 * Awards side by side; one opens over the page and the others are a step away. Which one is open lives
 * in the URL, so the badge at the top of an author's page, a shared link and a reload all land on it.
 */
export function AwardShelf({ awards }: { awards: Award[] }) {
  const [params, setParams] = useSearchParams();
  const at = awards.findIndex((award) => award.id === params.get('award'));
  const show = (id: string | null) => {
    const copy = new URLSearchParams(params);
    if (id) copy.set('award', id);
    else copy.delete('award');
    setParams(copy, { replace: true, preventScrollReset: true });
  };
  const open = awards[at];

  return (
    <>
      <ul className="hn-awards">
        {awards.map((award) => (
          <AwardCard
            key={award.id}
            award={award}
            onOpen={() => {
              show(award.id);
            }}
          />
        ))}
      </ul>
      {open ? (
        <AwardViewer
          award={open}
          position={`${String(at + 1)} з ${String(awards.length)}`}
          previous={awards[at - 1]?.id}
          next={awards[at + 1]?.id}
          show={show}
        />
      ) : null}
    </>
  );
}

function AwardViewer({
  award,
  position,
  previous,
  next,
  show,
}: {
  award: Award;
  position: string;
  previous: string | undefined;
  next: string | undefined;
  show: (id: string | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    // Older engines (and jsdom) may lack showModal; the open attribute still shows the panel.
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);

  const facts: [string, string][] = [
    ['Вид', AWARD_KINDS[award.kind]],
    ['Конкурс', award.contest_title],
    ['Номінація', award.nomination],
    ['Твір', award.entry_title],
    ['Місце', award.place ? String(award.place) : ''],
    ['Присудив', award.issuer],
    ['Пояснення', [award.description, award.note].filter(Boolean).join(' ')],
    ['Статус', award.status === 'confirmed' ? 'Підтверджена' : 'Відкликана'],
  ];

  return (
    // The arrows and Escape work from anywhere inside; a press on the backdrop closes.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="hn-viewer"
      aria-labelledby="hn-viewer-title"
      data-place={award.place ?? undefined}
      onClose={() => {
        show(null);
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) show(null);
      }}
      onKeyDown={(event) => {
        const to = event.key === 'ArrowLeft' ? previous : event.key === 'ArrowRight' ? next : null;
        if (to) show(to);
      }}
    >
      <div className="hn-viewer-body">
        <button
          type="button"
          className="hn-viewer-close"
          aria-label="Закрити"
          onClick={() => {
            show(null);
          }}
        >
          <X aria-hidden="true" size={20} />
        </button>
        <span className="hn-seal" aria-hidden="true">
          {award.place ?? <Medal size={28} />}
        </span>
        <h3 id="hn-viewer-title" className="hn-award-title">
          {award.title}
        </h3>
        <p className="hn-date">{day(award.created_at)}</p>
        <dl className="hn-facts">
          {facts
            .filter(([, value]) => value)
            .map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
        <p className="hn-actions">
          {award.certificate ? (
            <Link to={`/certificates/${award.certificate}`}>
              <FileText aria-hidden="true" size={16} /> Сертифікат
            </Link>
          ) : null}
          {award.contest_slug ? (
            <Link to={`/contests/${award.contest_slug}`}>До конкурсу</Link>
          ) : null}
        </p>
        <div className="hn-viewer-steps">
          <button
            type="button"
            aria-label="Попередня нагорода"
            disabled={!previous}
            onClick={() => {
              if (previous) show(previous);
            }}
          >
            <ChevronLeft aria-hidden="true" size={20} />
          </button>
          <span aria-live="polite">{position}</span>
          <button
            type="button"
            aria-label="Наступна нагорода"
            disabled={!next}
            onClick={() => {
              if (next) show(next);
            }}
          >
            <ChevronRight aria-hidden="true" size={20} />
          </button>
        </div>
      </div>
    </dialog>
  );
}
