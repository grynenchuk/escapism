import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { SearchField } from '@/shared/components/SearchField';
import { searchTerm } from '@/shared/lib/search';

/** Finds a person by name, for invitations. */
export function PersonPicker({
  label,
  busy,
  onPick,
}: {
  label: string;
  busy: boolean;
  onPick: (slug: string) => void;
}) {
  const [text, setText] = useState('');
  const q = searchTerm(text);
  const people = useQuery({
    queryKey: ['people', q],
    enabled: q !== '',
    queryFn: () => unwrap(api.GET('/api/v1/people', { params: { query: { q } } })),
  });
  return (
    <div className="grid max-w-md gap-2">
      <SearchField label={label} placeholder={label} value={text} onChange={setText} />
      {people.isError ? (
        <p role="alert" className="text-sm text-margin">
          Не вдалося знайти людей.
        </p>
      ) : null}
      {people.data && !people.data.length ? (
        <p className="text-sm text-quiet">Нікого не знайшли.</p>
      ) : null}
      {people.data?.length ? (
        <ul className="grid gap-1">
          {people.data.slice(0, 5).map((person) => (
            <li key={person.slug} className="flex items-center justify-between gap-2">
              <span className="min-w-0 wrap-anywhere">{person.alias}</span>
              <Button
                look="secondary"
                disabled={busy}
                aria-label={`Запросити: ${person.alias}`}
                onClick={() => {
                  onPick(person.slug);
                  setText('');
                }}
              >
                Запросити
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
