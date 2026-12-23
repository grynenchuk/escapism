import '@/shared/components/manuscript.css';

import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';

import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { FormFoot, FormSection, TextArea } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';
import { searchTerm } from '@/shared/lib/search';

import { useChallenge } from './api';

const DAYS = [
  { value: 1, label: '1 день', note: 'на одному подиху' },
  { value: 3, label: '3 дні', note: 'щоб відлежалось' },
  { value: 7, label: '7 днів', note: 'тиждень чернеток' },
  { value: 14, label: '14 днів', note: 'без поспіху' },
];

/** The letter that calls somebody out: a theme, a few words, a rival and a term. */
export function ChallengeForm({ opponent, onClose }: { opponent: string; onClose: () => void }) {
  const navigate = useNavigate();
  const challenge = useChallenge();
  const [slug, setSlug] = useState(opponent);
  const [theme, setTheme] = useState('');
  const [message, setMessage] = useState('');
  const [days, setDays] = useState(3);
  const daysLabel = useId();
  const rival = slug.trim().replace(/^@/, '');
  const term = DAYS.find((entry) => entry.value === days)?.label ?? '';

  return (
    <form
      aria-label="Новий виклик"
      className="duel-form manuscript grid min-w-0 gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        challenge.mutate(
          { opponent_slug: rival, theme, message, writing_days: days },
          { onSuccess: (duel) => void navigate(`/duels/${duel.id}`) },
        );
      }}
    >
      <FormSection title="Про що" text="Одна тема на двох: з неї все починається.">
        <TextField
          label="Тема"
          required
          minLength={3}
          maxLength={180}
          placeholder="Перший сніг"
          value={theme}
          onChange={(event) => {
            setTheme(event.target.value);
          }}
        />
        <TextArea
          label="Кілька слів супернику"
          rows={3}
          maxLength={500}
          value={message}
          onChange={(event) => {
            setMessage(event.target.value);
          }}
        />
      </FormSection>
      <FormSection title="З ким і доки" text="Кому кидаєш рукавичку і скільки часу на рядки.">
        <Rival slug={slug} onChange={setSlug} />
        <div role="radiogroup" aria-labelledby={daysLabel} className="duel-days">
          <p id={daysLabel} className="duel-caps">
            Часу на текст
          </p>
          <div>
            {DAYS.map((entry) => (
              <label key={entry.value}>
                <input
                  type="radio"
                  name="writing_days"
                  className="sr-only"
                  checked={days === entry.value}
                  onChange={() => {
                    setDays(entry.value);
                  }}
                />
                <strong>{entry.label}</strong>
                <span>{entry.note}</span>
              </label>
            ))}
          </div>
        </div>
      </FormSection>
      <FormFoot>
        <p className="duel-preview">
          Ти і <em>{rival ? `@${rival}` : 'твій суперник'}</em> напишете на тему{' '}
          <em>«{theme.trim() || '…'}»</em>. На текст — {term}.
        </p>
        {challenge.error ? <Notice tone="error" title={challenge.error.message} /> : null}
        <div className="flex flex-wrap justify-center gap-3">
          <Button type="submit" busy={challenge.isPending}>
            Кинути виклик
          </Button>
          <Button look="quiet" onClick={onClose}>
            Скасувати
          </Button>
        </div>
      </FormFoot>
    </form>
  );
}

/** The rival's address, with people found by what has been typed so far. */
function Rival({ slug, onChange }: { slug: string; onChange: (slug: string) => void }) {
  const q = slug.trim().replace(/^@/, '');
  const people = useQuery({
    queryKey: ['people', q],
    enabled: searchTerm(q) !== '',
    queryFn: () => unwrap(api.GET('/api/v1/people', { params: { query: { q } } })),
  });
  const found = people.data?.filter((person) => person.slug !== q).slice(0, 5) ?? [];
  return (
    <div className="grid min-w-0 content-start gap-3">
      <TextField
        label="Кого викликаєш"
        hint="Почни писати імʼя або встав адресу сторінки автора"
        required
        autoComplete="off"
        value={slug}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {found.length ? (
        <ul aria-label="Знайдені автори" className="duel-found">
          {found.map((person) => (
            <li key={person.slug}>
              <button
                type="button"
                onClick={() => {
                  onChange(person.slug);
                }}
              >
                <Avatar name={person.alias} size="sm" appearance={person.appearance} />
                <span>{person.alias}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
