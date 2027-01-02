import './event-works.css';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, Eye } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { useSeen } from '@/features/tracking/seen';
import { WorkMenu } from '@/features/works/WorkMenu';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Cover } from '@/shared/components/Cover';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { RichPreview } from '@/shared/components/RichText';
import { hue } from '@/shared/lib/hue';

type Work = components['schemas']['WorkCard'];

const FORMAT: Record<Work['format'], string> = { post: 'Допис', article: 'Стаття', book: 'Книга' };
const day = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' });

function EventWork({ work }: { work: Work }) {
  const { alias, slug, appearance } = work.author;
  const text = work.excerpt || work.summary;
  const seen = useSeen(work.id);
  return (
    <li ref={seen} className="ew-card" style={{ '--h': hue(alias) } as CSSProperties}>
      {work.cover_url ? (
        <Cover src={work.cover_url} name={work.title} className="ew-cover" />
      ) : null}
      <div className="ew-body">
        <div className="ew-head">
          <Link to={`/authors/${slug}`} className="ew-author">
            <Avatar name={alias} appearance={appearance} size="sm" />
            <span>
              <strong>
                {alias}
                <UserBadge appearance={appearance} size={14} />
              </strong>
              <time dateTime={work.published_at}>{day.format(Date.parse(work.published_at))}</time>
            </span>
          </Link>
          <WorkMenu work={work} className="ew-menu" />
        </div>
        <h3 className="ew-title">
          <Link to={`/works/${work.slug}`}>{work.title}</Link>
        </h3>
        {text ? (
          <p className="ew-text">
            <RichPreview text={text} />
          </p>
        ) : null}
        <div className="ew-foot">
          <span className="ew-rubric">{work.category?.label ?? FORMAT[work.format]}</span>
          <span>
            <Clock aria-hidden="true" size={14} /> {work.minutes} хв
          </span>
          <span aria-label={`Переглядів: ${String(work.view_count)}`}>
            <Eye aria-hidden="true" size={14} /> {work.view_count}
          </span>
          <span className="ew-read" aria-hidden="true">
            Читати <ArrowRight size={15} />
          </span>
        </div>
      </div>
    </li>
  );
}

/** What people wrote for the event: the works and the conversations that carry its tag. */
export function EventWorks({ tag }: { tag: string }) {
  const works = useQuery({
    queryKey: ['events', 'works', tag],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { tag, limit: 100 } } })),
  });
  if (works.isPending) return <Loader label="Шукаємо твори…" />;
  if (works.isError) return <Notice tone="error" title={works.error.message} />;
  const { items, total } = works.data;
  return (
    <div className="ew">
      <p className="ew-note">
        <span>
          Щоб твір зʼявився тут, додай до нього мітку <strong>{tag}</strong>.
        </span>
        {total ? <span>Творів: {total}</span> : null}
      </p>
      {items.length ? (
        <ul className="ew-list">
          {items.map((work) => (
            <EventWork key={work.id} work={work} />
          ))}
        </ul>
      ) : (
        <p className="text-quiet">Тут ще нічого немає. Можна бути серед перших.</p>
      )}
      <Link to={`/discussions?tag=${encodeURIComponent(tag)}`} className="text-sm underline">
        Дописи з цією міткою в «Обговоренні»
      </Link>
    </div>
  );
}
