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
import { hasBallots, hasJury, MIXED_SHARES } from '@/features/contests/judging';
import { JudgePicker } from '@/features/contests/Jury';
import { formatDate, SCOPE_LABELS } from '@/features/contests/labels';
import type { Contest, ContestAccess, ContestScope } from '@/features/contests/types';
import { ApiError } from '@/shared/api/errors';
import { Button, ButtonLink } from '@/shared/components/Button';
import { DateTimeField } from '@/shared/components/DateTimeField';
import { ErrorState } from '@/shared/components/ErrorState';
import { FormFoot, FormSection, SelectField, TextArea } from '@/shared/components/Field';
import { Helped } from '@/shared/components/Help';
import '@/shared/components/manuscript.css';
import { Empty } from '@/shared/components/Listing';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { ContestSteps, type StepState } from './ContestSteps';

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
  if (!access.data)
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
  // Only the very first answer is waited for: a refetch must not blink, nor take what was typed.
  if (contest.isPending || access.isPending) return <Loader full label="Відкриваємо конкурс…" />;
  if (!contest.data)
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
    'judges',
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
  // The furthest step opened. A contest being edited has been through them all.
  const [reached, setReached] = useState(contest ? STEPS.length - 1 : 0);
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
  const check = (of: Draft): Problems => ({
    ...problems(of),
    ...(!contest && hasJury(of.judging) && !of.judges.length
      ? { judges: 'Обери щонайменше одного суддю.' }
      : {}),
  });
  const current = check(draft);
  // A complaint from the last check goes as soon as its field is put right.
  const errorOf = (name: keyof Draft) => (local[name] ? current[name] : undefined) ?? server[name];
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
    const found = check(draft);
    const here = STEP_FIELDS.slice(0, next).flat();
    const blocking = here.filter((name) => found[name]);
    // Only steps already gone through are complained about, not ones still ahead.
    setLocal((shown) =>
      Object.fromEntries(
        Object.entries(found).filter(
          ([name]) => name in shown || here.includes(name as keyof Draft),
        ),
      ),
    );
    const first = STEP_FIELDS.findIndex((names) => names.some((name) => blocking.includes(name)));
    const target = first === -1 ? next : first;
    setStep(target);
    setReached((furthest) => Math.max(furthest, target));
  };

  const states = STEP_FIELDS.map((names, at): StepState => {
    if (names.some((name) => errorOf(name))) return 'error';
    return at !== step && at < reached ? 'done' : 'todo';
  });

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
      <ContestSteps labels={STEPS} current={step} states={states} onPick={goTo} />
      <form noValidate onSubmit={submit} className="grid min-w-0 gap-8">
        {/* Scrolls by itself on a wide screen; a new step starts from its top. */}
        <div key={step} className="contest-step-body">
          {step === 0 ? (
            <FormSection title="Про конкурс" text="Хто може брати участь і про що конкурс.">
              <Helped
                about="Тип конкурсу"
                text="Визначає, хто зможе подати роботу: твої підписники, учасники спільноти чи всі зареєстровані. Після публікації не змінюється."
              >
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
              </Helped>
              {draft.scope === 'community' ? (
                <Helped
                  about="Спільнота"
                  text="Подати роботу зможуть лише учасники цієї спільноти. Після публікації не змінюється."
                >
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
                </Helped>
              ) : null}
              <Helped
                about="Категорія"
                text="Тема конкурсу в каталозі. В офіційному конкурсі судити можуть лише підтверджені судді цієї категорії."
              >
                <SelectField label="Категорія" {...field('category_id')}>
                  <option value="">Без категорії</option>
                  {categories.data?.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </SelectField>
              </Helped>
              <Helped
                about="Назва"
                text="Її видно в каталозі й на сторінці конкурсу. З неї утворюється адреса сторінки."
              >
                <TextField label="Назва" maxLength={180} {...field('title')} />
              </Helped>
              <Helped
                about="Опис"
                text="Головний текст на сторінці конкурсу. Без нього конкурс не опублікувати."
              >
                <TextArea label="Опис" rows={6} maxLength={10_000} {...field('description')} />
              </Helped>
            </FormSection>
          ) : null}
          {step === 1 ? (
            <>
              <FormSection title="Умови участі" text="Правила, вимоги та кількість місць.">
                <Helped
                  about="Правила"
                  text="Учасники читають їх на сторінці конкурсу. Сайт їх сам не перевіряє."
                >
                  <TextArea label="Правила" rows={4} maxLength={10_000} {...field('rules')} />
                </Helped>
                <Helped
                  about="Вимоги до робіт"
                  text="Якими мають бути вірші. Сайт це сам не перевіряє."
                >
                  <TextArea
                    label="Вимоги до робіт"
                    rows={3}
                    maxLength={5000}
                    {...field('requirements')}
                  />
                </Helped>
                <fieldset className="contents" disabled={locked}>
                  <Helped
                    about="Віршів від автора"
                    text="Скільки робіт може подати одна людина. Після першої роботи не змінюється."
                  >
                    <SelectField label="Віршів від автора" {...field('max_entries_per_author')}>
                      <option value="1">1</option>
                      <option value="2">2</option>
                      <option value="3">3</option>
                    </SelectField>
                  </Helped>
                  <Helped
                    about="Кількість місць"
                    text="Коли місця зайняті, нові автори не зможуть податися. Після першої роботи не змінюється."
                  >
                    <TextField
                      label="Кількість місць"
                      hint="Порожньо — без обмежень."
                      type="number"
                      min={1}
                      {...field('max_participants')}
                    />
                  </Helped>
                </fieldset>
              </FormSection>
              <FormSection title="Строки" text="Коли приймати роботи й оцінювати їх.">
                <Helped about="Початок прийому" text="З цього моменту можна подавати роботи.">
                  <DateTimeField label="Початок прийому" {...field('submissions_open_at')} />
                </Helped>
                <Helped
                  about="Кінець прийому"
                  text="Після цього роботи не приймають і починається оцінювання."
                >
                  <DateTimeField label="Кінець прийому" {...field('submissions_close_at')} />
                </Helped>
                <Helped
                  about="Кінець оцінювання"
                  text="До цього часу голосують читачі або оцінюють судді. Потім підсумки фіксуються."
                >
                  <DateTimeField label="Кінець оцінювання" {...field('voting_close_at')} />
                </Helped>
                <Helped
                  about="Дата проведення (необовʼязково)"
                  text="Лише інформація для читачів: на прийом і оцінювання не впливає."
                >
                  <DateTimeField label="Дата проведення (необовʼязково)" {...field('held_at')} />
                </Helped>
                <Helped
                  about="Оголошення результатів"
                  text="До цього часу результати приховані. Порожньо — оголошуються одразу після оцінювання."
                >
                  <DateTimeField
                    label="Оголошення результатів"
                    hint="Порожньо — одразу після оцінювання."
                    {...field('results_announce_at')}
                  />
                </Helped>
              </FormSection>
            </>
          ) : null}
          {step === 2 ? (
            <FormSection title="Оцінювання" text="Хто визначає переможців і як.">
              {locked ? (
                <p className="text-quiet">Після першої роботи порядок оцінювання не змінюється.</p>
              ) : null}
              <fieldset className="contents" disabled={locked}>
                <div className="contest-narrow">
                  <Helped
                    about="Переможців визначають"
                    text="Читачі — переможців обирають голосуванням за бали. Журі — обрані тобою судді оцінюють за критеріями, читацького голосування немає. Журі та читачі — підсумок на 70% з оцінки журі й на 30% з голосів читачів."
                  >
                    <SelectField label="Переможців визначають" {...field('judging')}>
                      <option value="readers">Читачі голосуванням</option>
                      <option value="jury">Журі за критеріями</option>
                      <option value="mixed">Журі та читачі (70% / 30%)</option>
                    </SelectField>
                  </Helped>
                </div>
                {hasBallots(draft.judging) ? (
                  <section className="contest-group" aria-labelledby="group-readers">
                    <h3 id="group-readers">Голоси читачів</h3>
                    <div className="contest-points">
                      <Helped
                        about="Балів за 1 місце"
                        text="Скільки балів отримує вірш, коли читач ставить його першим. Від суми балів залежить місце."
                      >
                        <TextField
                          label="Балів за 1 місце"
                          type="number"
                          min={1}
                          {...field('points_first')}
                        />
                      </Helped>
                      <Helped
                        about="Балів за 2 місце"
                        text="Скільки балів дає друге місце в голосі читача. Менше, ніж за перше."
                      >
                        <TextField
                          label="Балів за 2 місце"
                          type="number"
                          min={1}
                          {...field('points_second')}
                        />
                      </Helped>
                      <Helped
                        about="Балів за 3 місце"
                        text="Скільки балів дає третє місце в голосі читача. Менше, ніж за друге."
                      >
                        <TextField
                          label="Балів за 3 місце"
                          type="number"
                          min={1}
                          {...field('points_third')}
                        />
                      </Helped>
                    </div>
                  </section>
                ) : null}
                {hasJury(draft.judging) ? (
                  <section className="contest-group" aria-labelledby="group-jury">
                    <h3 id="group-jury">Журі</h3>
                    <div className="contest-narrow">
                      {contest ? (
                        <p className="text-sm text-quiet">Суддів змінюють на сторінці конкурсу.</p>
                      ) : (
                        <Helped
                          about="Судді"
                          text="Обрати можна людей із відкритим профілем; вони отримають запрошення. Опублікувати конкурс можна, коли всі дадуть відповідь і хоча б один погодиться."
                        >
                          <JudgePicker
                            chosen={draft.judges}
                            error={errorOf('judges')}
                            onChange={(judges) => {
                              set('judges', judges);
                            }}
                          />
                        </Helped>
                      )}
                    </div>
                    <div className="grid gap-2">
                      <Helped
                        about="Критерії"
                        text="Судді ставлять бал за кожен критерій. Вага показує, наскільки критерій важить у підсумковій оцінці, від якої залежить місце."
                      >
                        <p className="pr-9 font-medium">Критерії</p>
                      </Helped>
                      {draft.criteria.length ? (
                        <div
                          className="contest-criterion contest-criterion-head"
                          aria-hidden="true"
                        >
                          <span>Назва</span>
                          <span>Макс. бал</span>
                          <span>Вага</span>
                        </div>
                      ) : null}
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
                      <p className="text-sm text-quiet">Без критеріїв буде стандартний набір.</p>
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
                    <div className="contest-pair">
                      <Helped
                        about="Суддів на одну роботу"
                        text="Скільки суддів оцінить кожен вірш. Менше число — менше читання для кожного судді. Порожньо — всі судді читають усе."
                      >
                        <TextField
                          label="Суддів на одну роботу"
                          hint="Порожньо — кожен суддя оцінює всі роботи."
                          type="number"
                          min={1}
                          max={20}
                          {...field('judges_per_entry')}
                        />
                      </Helped>
                      <Helped
                        about="Анонімне суддівство"
                        text="Судді не бачать, хто автор вірша. Роботи приховані й від інших читачів, доки не оголошено результати."
                      >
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
                      </Helped>
                    </div>
                  </section>
                ) : null}
              </fieldset>
              <section className="contest-group" aria-labelledby="group-results">
                <h3 id="group-results">Результати</h3>
                <Helped
                  about="Номінації (необовʼязково)"
                  text="Додаткові відзнаки, які ти присуджуєш, коли підтверджуєш результати. На місця не впливають."
                >
                  <TextArea
                    label="Номінації (необовʼязково)"
                    hint="Кожна з нового рядка."
                    rows={3}
                    {...field('nominations')}
                  />
                </Helped>
                <div className="contest-narrow">
                  <Helped
                    about="Результати бачать"
                    text="Хто зможе відкрити таблицю результатів після оголошення."
                  >
                    <SelectField label="Результати бачать" {...field('results_visibility')}>
                      <option value="public">Усі</option>
                      <option value="participants">Лише учасники, судді та організатор</option>
                    </SelectField>
                  </Helped>
                </div>
              </section>
            </FormSection>
          ) : null}
          {step === 3 ? <Preview draft={draft} community={community} /> : null}
        </div>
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
      [
        hasJury(draft.judging)
          ? `${draft.judging === 'mixed' ? MIXED_SHARES : 'журі'}${draft.anonymous ? ', анонімно' : ''}`
          : null,
        hasBallots(draft.judging)
          ? `читачі: ${draft.points_first} / ${draft.points_second} / ${draft.points_third}`
          : null,
      ]
        .filter(Boolean)
        .join('; '),
    ],
  ];
  if (hasJury(draft.judging) && draft.judges.length)
    facts.push(['Судді', draft.judges.map((item) => item.alias).join(', ')]);
  const texts: [string, string][] = [
    ['Опис', draft.description],
    ['Правила', draft.rules],
    ['Вимоги до робіт', draft.requirements],
    ['Номінації', draft.nominations],
    [
      'Критерії',
      hasJury(draft.judging)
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
