import { useState } from 'react';

import { useCategories, useContestAccess, useRequestQualification } from '@/features/contests/api';
import { qualificationName, QUALIFICATION_STATES } from '@/features/contests/labels';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { SelectField, TextArea } from '@/shared/components/Field';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

import { Section } from './Section';

/** What the person may organise or judge, and the request for more. */
export function ContestRightsSection() {
  const access = useContestAccess();
  const categories = useCategories();
  const ask = useRequestQualification();
  const [kind, setKind] = useState<'organizer' | 'judge'>('organizer');
  const [category, setCategory] = useState('');
  const [message, setMessage] = useState('');
  return (
    <Section title="Конкурси: мої можливості">
      {access.isPending ? (
        <Skeleton count={2} />
      ) : access.isError ? (
        <ErrorState compact title="Не завантажилось" onRetry={() => void access.refetch()} />
      ) : (
        <>
          <ul className="mt-4 grid gap-2">
            <li>
              Конкурси для підписників:{' '}
              <strong>{access.data.followers ? 'можна' : 'потрібна кваліфікація'}</strong>
              {access.data.followers_limit
                ? ` (зараз ${String(access.data.followers_running)} з ${String(access.data.followers_limit)})`
                : ''}
            </li>
            <li>
              Конкурси спільнот:{' '}
              <strong>
                {access.data.communities.map((item) => item.name).join(', ') ||
                  'якщо ти керуєш спільнотою'}
              </strong>
            </li>
            {access.data.official ? <li>Офіційні конкурси: можна</li> : null}
          </ul>
          {access.data.qualifications.length ? (
            <ul className="mt-4 grid gap-1">
              {access.data.qualifications.map((row) => (
                <li key={row.id}>
                  {qualificationName(row)} — {QUALIFICATION_STATES[row.status]}
                  {row.note ? <span className="text-quiet"> · {row.note}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-4">
            <ButtonLink to="/contests?show=judging" look="secondary">
              Конкурси, де я суджу
            </ButtonLink>
          </div>
        </>
      )}
      <h3 className="mt-8 border-t border-rule pt-6 font-medium">Нова заявка</h3>
      <form
        className="mt-3 grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          ask.mutate(
            { kind, category_id: kind === 'judge' && category ? category : null, message },
            {
              onSuccess: () => {
                setMessage('');
              },
            },
          );
        }}
      >
        <SelectField
          label="Чого хочеш"
          value={kind}
          onChange={(event) => {
            setKind(event.target.value as 'organizer' | 'judge');
          }}
        >
          <option value="organizer">Стати організатором</option>
          <option value="judge">Підтвердити суддівство</option>
        </SelectField>
        {kind === 'judge' ? (
          <SelectField
            label="Категорія"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
            }}
          >
            <option value="">Усі категорії</option>
            {categories.data?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </SelectField>
        ) : null}
        <TextArea
          label="Про твій досвід"
          rows={3}
          maxLength={1000}
          value={message}
          onChange={(event) => {
            setMessage(event.target.value);
          }}
        />
        {ask.error ? <Notice tone="error" title={ask.error.message} /> : null}
        {ask.isSuccess ? <Notice tone="success" title="Заявку надіслано." /> : null}
        <div>
          <Button type="submit" busy={ask.isPending}>
            Надіслати заявку
          </Button>
        </div>
      </form>
    </Section>
  );
}
