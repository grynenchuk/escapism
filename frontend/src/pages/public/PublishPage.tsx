import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { DocumentSections, Linked } from '@/shared/components/DocumentText';
import { SheetRow } from '@/shared/components/Sheet';
// A copy of backend/app/modules/seo/publish.json, which the server puts into the page for crawlers.
import page from '@/shared/content/publish.json';

const ACTION =
  'inline-flex min-h-11 items-center rounded-sm bg-margin px-5 py-2 font-medium text-on-margin hover:bg-ink hover:text-paper';

/** What someone looking for a place to publish finds: how it works and where to begin. */
export function PublishPage() {
  const me = useMe().data;
  const action = me
    ? { to: '/author', label: 'Перейти до моїх творів' }
    : { to: '/register', label: 'Зареєструватися й опублікувати' };
  return (
    <SheetRow note="Для авторів">
      <article className="max-w-prose wrap-break-word">
        {/* The same tab title as the server writes. */}
        <title>{`${page.title} — Escapism`}</title>
        <h1 className="text-title font-medium">{page.title}</h1>
        <p className="mt-6">
          <Linked text={page.intro} />
        </p>
        <Link to={action.to} className={`mt-6 ${ACTION}`}>
          {action.label}
        </Link>
        <DocumentSections sections={page.sections} />
      </article>
    </SheetRow>
  );
}
