import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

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
    <div className="grid gap-4">
      <p className="text-sm text-quiet">
        Щоб твір зʼявився тут, додай до нього мітку <strong>{tag}</strong>.
        {total ? ` Творів: ${String(total)}.` : ''}
      </p>
      {items.length ? (
        <ul className="grid gap-3">
          {items.map((work) => (
            <li key={work.id} className="grid gap-2 rounded-sm border border-rule p-4">
              <span className="flex items-center gap-2 text-sm">
                <Avatar name={work.author.alias} appearance={work.author.appearance} size="sm" />
                <Link to={`/authors/${work.author.slug}`}>{work.author.alias}</Link>
              </span>
              <Link to={`/works/${work.slug}`} className="font-medium underline">
                {work.title}
              </Link>
              <p className="line-clamp-3 font-reading text-quiet">{work.excerpt}</p>
            </li>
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
