import './contest-form.css';

import { type SyntheticEvent, useState } from 'react';
import { useNavigate, useParams } from 'react-router';

import { useContest, useCreateContest, useUpdateContest } from '@/features/contests/api';
import { ContestGone } from '@/features/contests/ContestGone';
import { changesOf, type Draft, draftOf, inputOf, problems } from '@/features/contests/form';
import type { Contest } from '@/features/contests/types';
import { ApiError } from '@/shared/api/errors';
import { Button, ButtonLink } from '@/shared/components/Button';
import { FormFoot, FormSection, SelectField, TextArea } from '@/shared/components/Field';
import '@/shared/components/manuscript.css';
import { Empty } from '@/shared/components/Listing';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

export function NewContestPage() {
  return <Form />;
}

export function EditContestPage() {
  const { slug = '' } = useParams();
  const contest = useContest(slug);
  if (contest.isPending || contest.isFetching) return <Loader full label="Відкриваємо конкурс…" />;
  if (contest.isError)
    return <ContestGone error={contest.error} onRetry={() => void contest.refetch()} />;
  const { can_manage, status, phase } = contest.data;
  if (!can_manage || status === 'cancelled' || (status === 'published' && phase === 'finished'))
    return (
      <Empty title="Цей конкурс не можна редагувати">
        <ButtonLink to={`/contests/${slug}`} look="secondary">
          До конкурсу
        </ButtonLink>
      </Empty>
    );
  return <Form key={slug} contest={contest.data} />;
}

function Form({ contest }: { contest?: Contest }) {
  const [initial] = useState<Draft>(() => draftOf(contest));
  const [draft, setDraft] = useState<Draft>(initial);
  const [local, setLocal] = useState<Partial<Record<string, string>>>({});
  const create = useCreateContest();
  const update = useUpdateContest(contest?.slug ?? '');
  const navigate = useNavigate();
  const failed = create.error ?? update.error;
  const server = failed instanceof ApiError ? failed.fields : {};
  const locked = contest?.status === 'published' && contest.entries_count > 0;

  const field = (name: keyof Draft) => ({
    value: draft[name],
    error: local[name] ?? server[name],
    onChange: (change: { target: { value: string } }) => {
      setDraft((current) => ({ ...current, [name]: change.target.value }));
    },
  });

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const found = problems(draft);
    setLocal(found);
    if (Object.keys(found).length) return;
    const done = (saved: Contest) => void navigate(`/contests/${saved.slug}`);
    if (contest) update.mutate(changesOf(initial, draft), { onSuccess: done });
    else create.mutate(inputOf(draft), { onSuccess: done });
  };

  return (
    <div className="contest-form-page manuscript mx-auto grid w-full max-w-(--page-wide) min-w-0 gap-8">
      <title>{`${contest ? 'Редагування конкурсу' : 'Новий конкурс'} · Escapism`}</title>
      <Masthead
        kicker="Конкурси"
        title={contest ? 'Редагувати конкурс' : 'Новий конкурс'}
        lead={
          !contest || contest.status === 'draft'
            ? 'Спочатку це чернетка: її бачите лише ви. Для публікації потрібні опис і всі три строки.'
            : 'Конкурс опубліковано: строки можна лише подовжити.'
        }
      />
      <form noValidate onSubmit={submit} className="grid min-w-0 gap-8">
        <FormSection title="Про конкурс" text="Назва й умови: з них починається читання.">
          <TextField label="Назва" maxLength={180} {...field('title')} />
          <TextArea label="Опис і умови" rows={8} maxLength={10_000} {...field('description')} />
        </FormSection>
        <FormSection title="Строки" text="Коли приймати вірші й доки голосувати.">
          <TextField
            label="Початок прийому"
            type="datetime-local"
            {...field('submissions_open_at')}
          />
          <TextField
            label="Кінець прийому"
            type="datetime-local"
            {...field('submissions_close_at')}
          />
          <TextField
            label="Кінець голосування"
            type="datetime-local"
            {...field('voting_close_at')}
          />
        </FormSection>
        <FormSection title="Бали й ліміти" text="Чого варте кожне місце.">
          {locked ? <p className="text-quiet">Після першої заявки вони не змінюються.</p> : null}
          <fieldset className="contents" disabled={locked}>
            <TextField label="Балів за 1 місце" type="number" min={1} {...field('points_first')} />
            <TextField label="Балів за 2 місце" type="number" min={1} {...field('points_second')} />
            <TextField label="Балів за 3 місце" type="number" min={1} {...field('points_third')} />
            <SelectField label="Віршів від автора" {...field('max_entries_per_author')}>
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3">3</option>
            </SelectField>
            <TextField
              label="Ліміт учасників"
              hint="Порожньо — без обмежень."
              type="number"
              min={1}
              {...field('max_participants')}
            />
          </fieldset>
        </FormSection>
        <FormFoot>
          {failed ? <Notice tone="error" title={failed.message} /> : null}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" busy={create.isPending || update.isPending}>
              {contest ? 'Зберегти' : 'Створити чернетку'}
            </Button>
            <ButtonLink to={contest ? `/contests/${contest.slug}` : '/contests'} look="quiet">
              Скасувати
            </ButtonLink>
          </div>
        </FormFoot>
      </form>
    </div>
  );
}
