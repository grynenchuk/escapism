import './contest-form.css';

import { type SyntheticEvent, useState } from 'react';
import { useNavigate, useParams } from 'react-router';

import {
  useCategories,
  useContest,
  useContestAccess,
  useCreateContest,
  useUpdateContest,
} from '@/features/contests/api';
import { ContestGone } from '@/features/contests/ContestGone';
import {
  changesOf,
  type Draft,
  draftOf,
  inputOf,
  type Problems,
  problems,
} from '@/features/contests/form';
import { formatDate, SCOPE_LABELS } from '@/features/contests/labels';
import type { Contest, ContestAccess, ContestScope } from '@/features/contests/types';
import { ApiError } from '@/shared/api/errors';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { FormFoot, FormSection, SelectField, TextArea } from '@/shared/components/Field';
import '@/shared/components/manuscript.css';
import { Empty } from '@/shared/components/Listing';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

/** The scopes this person may open a contest in. */
function scopesOf(access: ContestAccess): ContestScope[] {
  const scopes: ContestScope[] = [];
  if (access.followers) scopes.push('followers');
  if (access.communities.length) scopes.push('community');
  if (access.official) scopes.push('official');
  return scopes;
}

export function NewContestPage() {
  const access = useContestAccess();
  if (access.isPending) return <Loader full label="Перевіряємо можливості…" />;
  if (access.isError)
    return (
      <ErrorState
        title="Форма не завантажилась"
        text={access.error.message}
        onRetry={() => void access.refetch()}
      />
    );
  if (!scopesOf(access.data).length)
    return (
      <Empty title="Поки що ти не можеш створити конкурс">
        <p>
          Для конкурсу спільноти треба нею керувати, для конкурсу підписників — мати кваліфікацію
          організатора.
        </p>
        <ButtonLink to="/account" look="secondary">
          Подати заявку в кабінеті
        </ButtonLink>
      </Empty>
    );
  return <Form access={access.data} />;
}

export function EditContestPage() {
  const { slug = '' } = useParams();
  const contest = useContest(slug);
  const access = useContestAccess();
  if (contest.isPending || contest.isFetching || access.isPending)
    return <Loader full label="Відкриваємо конкурс…" />;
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
  return <Form key={slug} contest={contest.data} access={access.data} />;
}

const STEPS = ['Основне', 'Участь і строки', 'Оцінювання', 'Перевірка'] as const;

const STEP_FIELDS: (keyof Draft)[][] = [
  ['scope', 'community_slug', 'category_id', 'title', 'description'],
  [
    'rules',
    'requirements',
    'submissions_open_at',
    'submissions_close_at',
    'voting_close_at',
    'held_at',
    'results_announce_at',
    'max_entries_per_author',
    'max_participants',
  ],
  [
    'judging',
    'criteria',
    'judges_per_entry',
    'nominations',
    'results_visibility',
    'points_first',
    'points_second',
    'points_third',
  ],
  [],
];

function Form({ contest, access }: { contest?: Contest; access?: ContestAccess | undefined }) {
  const [initial] = useState<Draft>(() =>
    draftOf(contest, access ? scopesOf(access)[0] : undefined),
  );
  const [draft, setDraft] = useState<Draft>(initial);
  const [local, setLocal] = useState<Problems>({});
  const [step, setStep] = useState(0);
  const categories = useCategories();
  const create = useCreateContest();
  const update = useUpdateContest(contest?.slug ?? '');
  const navigate = useNavigate();
  const failed = create.error ?? update.error;
  const server: Partial<Record<string, string>> = failed instanceof ApiError ? failed.fields : {};
  const published = contest?.status === 'published';
  const locked = published && contest.entries_count > 0;

  const set = <K extends keyof Draft>(name: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [name]: value }));
  };
  const errorOf = (name: keyof Draft) => local[name] ?? server[name];
  const field = (name: keyof Draft) => ({
    value: draft[name] as string,
    error: errorOf(name),
    onChange: (change: { target: { value: string } }) => {
      setDraft((current) => ({ ...current, [name]: change.target.value }));
    },
  });

  const scopes = access ? scopesOf(access) : [];
  if (contest && !scopes.includes(contest.scope)) scopes.push(contest.scope);
  const community =
    access?.communities.find((item) => item.slug === draft.community_slug)?.name ??
    contest?.community?.name;

  const goTo = (next: number) => {
    const found = problems(draft);
    const here = STEP_FIELDS.slice(0, next).flat();
    const blocking = here.filter((name) => found[name]);
    setLocal(found);
    const first = STEP_FIELDS.findIndex((names) => names.some((name) => blocking.includes(name)));
    setStep(first === -1 ? next : first);
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (step < STEPS.length - 1) {
      goTo(step + 1);
      return;
    }
    const done = (saved: Contest) => void navigate(`/contests/${saved.slug}`);
    if (contest) update.mutate(changesOf(initial, draft), { onSuccess: done });
    else create.mutate(inputOf(draft), { onSuccess: done });
  };

  const criterion = (at: number, change: Partial<Draft['criteria'][number]>) => {
    set(
      'criteria',
      draft.criteria.map((item, index) => (index === at ? { ...item, ...change } : item)),
    );
  };

  return (
    <div className="contest-form-page manuscript mx-auto grid w-full max-w-(--page-wide) min-w-0 gap-8">
      <title>{`${contest ? 'Редагування конкурсу' : 'Новий конкурс'} · Escapism`}</title>
      <Masthead
        kicker="Конкурси"
        title={contest ? 'Редагувати конкурс' : 'Новий конкурс'}
        lead={
          published
            ? 'Конкурс опубліковано: строки можна лише подовжити.'
            : 'Спочатку це чернетка: її бачиш лише ти. Для публікації потрібні опис і всі три строки.'
        }
      />
      <nav aria-label="Кроки" className="contest-steps">
        {STEPS.map((label, at) => (
          <button
            key={label}
            type="button"
            aria-current={step === at ? 'step' : undefined}
            onClick={() => {
              goTo(at);
            }}
          >
            <span>{at + 1}</span> {label}
          </button>
        ))}
      </nav>
      <form noValidate onSubmit={submit} className="grid min-w-0 gap-8">
        {step === 0 ? (
          <FormSection title="Про конкурс" text="Хто може брати участь і про що конкурс.">
            <SelectField
              label="Тип конкурсу"
              disabled={published}
              {...field('scope')}
              hint={
                draft.scope === 'followers'
                  ? 'У загальному каталозі; участь — для твоїх підписників.'
                  : draft.scope === 'community'
                    ? 'Участь — лише для учасників спільноти.'
                    : 'Участь відкрита для всіх зареєстрованих.'
              }
            >
              {scopes.map((scope) => (
                <option key={scope} value={scope}>
                  {SCOPE_LABELS[scope]}
                </option>
              ))}
            </SelectField>
            {draft.scope === 'community' ? (
              <SelectField label="Спільнота" disabled={published} {...field('community_slug')}>
                <option value="">Обери спільноту</option>
                {contest?.community &&
                !access?.communities.some((item) => item.slug === contest.community?.slug) ? (
                  <option value={contest.community.slug}>{contest.community.name}</option>
                ) : null}
                {access?.communities.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </SelectField>
            ) : null}
            <SelectField label="Категорія" {...field('category_id')}>
              <option value="">Без категорії</option>
              {categories.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </SelectField>
            <TextField label="Назва" maxLength={180} {...field('title')} />
            <TextArea label="Опис" rows={6} maxLength={10_000} {...field('description')} />
          </FormSection>
        ) : null}
        {step === 1 ? (
          <>
            <FormSection title="Умови участі" text="Правила, вимоги та кількість місць.">
              <TextArea label="Правила" rows={4} maxLength={10_000} {...field('rules')} />
              <TextArea
                label="Вимоги до робіт"
                rows={3}
                maxLength={5000}
                {...field('requirements')}
              />
              <fieldset className="contents" disabled={locked}>
                <SelectField label="Віршів від автора" {...field('max_entries_per_author')}>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                </SelectField>
                <TextField
                  label="Кількість місць"
                  hint="Порожньо — без обмежень."
                  type="number"
                  min={1}
                  {...field('max_participants')}
                />
              </fieldset>
            </FormSection>
            <FormSection title="Строки" text="Коли приймати роботи й оцінювати їх.">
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
                label="Кінець оцінювання"
                type="datetime-local"
                {...field('voting_close_at')}
              />
              <TextField
                label="Дата проведення (необовʼязково)"
                type="datetime-local"
                {...field('held_at')}
              />
              <TextField
                label="Оголошення результатів"
                hint="Порожньо — одразу після оцінювання."
                type="datetime-local"
                {...field('results_announce_at')}
              />
            </FormSection>
          </>
        ) : null}
        {step === 2 ? (
          <FormSection title="Оцінювання" text="Хто визначає переможців і як.">
            {locked ? (
              <p className="text-quiet">Після першої роботи порядок оцінювання не змінюється.</p>
            ) : null}
            <fieldset className="contents" disabled={locked}>
              <SelectField label="Переможців визначають" {...field('judging')}>
                <option value="readers">Читачі голосуванням</option>
                <option value="jury">Журі за критеріями</option>
              </SelectField>
              {draft.judging === 'readers' ? (
                <>
                  <TextField
                    label="Балів за 1 місце"
                    type="number"
                    min={1}
                    {...field('points_first')}
                  />
                  <TextField
                    label="Балів за 2 місце"
                    type="number"
                    min={1}
                    {...field('points_second')}
                  />
                  <TextField
                    label="Балів за 3 місце"
                    type="number"
                    min={1}
                    {...field('points_third')}
                  />
                </>
              ) : (
                <>
                  <div className="grid gap-2">
                    <p className="font-medium">Критерії</p>
                    {draft.criteria.map((item, at) => (
                      <div key={at} className="contest-criterion">
                        <input
                          aria-label={`Назва критерію ${String(at + 1)}`}
                          placeholder="Назва"
                          maxLength={80}
                          value={item.name}
                          onChange={(event) => {
                            criterion(at, { name: event.target.value });
                          }}
                        />
                        <input
                          aria-label={`Максимум балів, критерій ${String(at + 1)}`}
                          type="number"
                          min={1}
                          max={100}
                          value={item.max}
                          onChange={(event) => {
                            criterion(at, { max: event.target.value });
                          }}
                        />
                        <input
                          aria-label={`Вага, критерій ${String(at + 1)}`}
                          type="number"
                          min={1}
                          max={100}
                          value={item.weight}
                          onChange={(event) => {
                            criterion(at, { weight: event.target.value });
                          }}
                        />
                        <Button
                          look="quiet"
                          aria-label={`Прибрати критерій ${String(at + 1)}`}
                          onClick={() => {
                            set(
                              'criteria',
                              draft.criteria.filter((_, index) => index !== at),
                            );
                          }}
                        >
                          ×
                        </Button>
                      </div>
                    ))}
                    <p className="text-sm text-quiet">
                      Назва, найбільший бал і вага. Без критеріїв буде стандартний набір.
                    </p>
                    {errorOf('criteria') ? (
                      <p className="text-sm text-margin">{errorOf('criteria')}</p>
                    ) : null}
                    {draft.criteria.length < 10 ? (
                      <Button
                        look="secondary"
                        onClick={() => {
                          set('criteria', [
                            ...draft.criteria,
                            { name: '', max: '10', weight: '1' },
                          ]);
                        }}
                      >
                        Додати критерій
                      </Button>
                    ) : null}
                  </div>
                  <TextField
                    label="Суддів на одну роботу"
                    hint="Порожньо — кожен суддя оцінює всі роботи."
                    type="number"
                    min={1}
                    max={20}
                    {...field('judges_per_entry')}
                  />
                  <label className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={draft.anonymous}
                      onChange={(event) => {
                        set('anonymous', event.target.checked);
                      }}
                    />
                    Анонімне суддівство: судді не бачать авторів
                  </label>
                  <p className="text-sm text-quiet">
                    Суддів запрошують на сторінці конкурсу після створення чернетки.
                  </p>
                </>
              )}
            </fieldset>
            <TextArea
              label="Номінації (необовʼязково)"
              hint="Кожна з нового рядка."
              rows={3}
              {...field('nominations')}
            />
            <SelectField label="Результати бачать" {...field('results_visibility')}>
              <option value="public">Усі</option>
              <option value="participants">Лише учасники, судді та організатор</option>
            </SelectField>
          </FormSection>
        ) : null}
        {step === 3 ? <Preview draft={draft} community={community} /> : null}
        <FormFoot>
          {failed ? <Notice tone="error" title={failed.message} /> : null}
          {Object.values(server).length ? (
            <ul className="text-sm text-margin">
              {Object.entries(server).map(([name, message]) => (
                <li key={name}>{message}</li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap gap-3">
            {step ? (
              <Button
                look="secondary"
                onClick={() => {
                  setStep(step - 1);
                }}
              >
                Назад
              </Button>
            ) : null}
            {/* Separate keys: a "next" button must not turn into the submit button under a click. */}
            {step < STEPS.length - 1 ? (
              <Button key="next" type="submit">
                Далі
              </Button>
            ) : (
              <Button key="save" type="submit" busy={create.isPending || update.isPending}>
                {contest ? 'Зберегти' : 'Створити чернетку'}
              </Button>
            )}
            <ButtonLink to={contest ? `/contests/${contest.slug}` : '/contests'} look="quiet">
              Скасувати
            </ButtonLink>
          </div>
        </FormFoot>
      </form>
    </div>
  );
}

/** What readers will see, before anything is saved. */
function Preview({ draft, community }: { draft: Draft; community: string | undefined }) {
  const input = inputOf(draft);
  const when = (value: string | null | undefined) => (value ? formatDate(value) : 'не вказано');
  const facts: [string, string][] = [
    ['Тип', `${SCOPE_LABELS[draft.scope]}${community ? ` · ${community}` : ''}`],
    ['Прийом', `${when(input.submissions_open_at)} — ${when(input.submissions_close_at)}`],
    ['Оцінювання до', when(input.voting_close_at)],
    ['Результати', input.results_announce_at ? when(input.results_announce_at) : 'одразу'],
    ['Місць', draft.max_participants || 'без обмежень'],
    ['Робіт від автора', draft.max_entries_per_author],
    [
      'Переможців визначають',
      draft.judging === 'jury'
        ? `журі${draft.anonymous ? ', анонімно' : ''}`
        : `читачі: ${draft.points_first} / ${draft.points_second} / ${draft.points_third}`,
    ],
  ];
  const texts: [string, string][] = [
    ['Опис', draft.description],
    ['Правила', draft.rules],
    ['Вимоги до робіт', draft.requirements],
    ['Номінації', draft.nominations],
    [
      'Критерії',
      draft.judging === 'jury'
        ? draft.criteria
            .map((item) => `${item.name} — до ${item.max}, вага ${item.weight}`)
            .join('\n')
        : '',
    ],
  ];
  return (
    <FormSection title="Так це побачать" text="Перевір перед збереженням.">
      <article className="contest-preview">
        <h3>{draft.title || 'Без назви'}</h3>
        <dl>
          {facts.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {texts
          .filter(([, text]) => text.trim())
          .map(([title, text]) => (
            <section key={title}>
              <h4>{title}</h4>
              <p>{text}</p>
            </section>
          ))}
      </article>
    </FormSection>
  );
}
