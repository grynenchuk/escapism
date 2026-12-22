import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { SelectField, TextArea } from '@/shared/components/Field';
import { TextField } from '@/shared/components/TextField';
import { Helped } from '@/shared/components/Help';

import { slugOf, useAdminAction, useMetrics } from './admin';
import { AdminForm, Block, Conditions, Loaded, Rows, WithReason } from './AdminParts';
import { CATEGORIES, ICONS, RARITY } from './labels';

type Definition = components['schemas']['AchievementAdminOut'];
type Input = components['schemas']['AchievementIn'];

const useDefinitions = () =>
  useQuery({
    queryKey: ['honours-admin', 'achievements'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/achievements')),
  });

export function Achievements() {
  const definitions = useDefinitions();
  const metrics = useMetrics();
  const [editing, setEditing] = useState<Definition | null>(null);
  const patch = useAdminAction(
    ({ id, body }: { id: string; body: components['schemas']['AchievementUpdate'] }) =>
      unwrap(
        api.PATCH('/api/v1/admin/achievements/{achievement_id}', {
          params: { path: { achievement_id: id } },
          body,
        }),
      ),
  );
  const remove = useAdminAction((id: string) =>
    unwrap(
      api.DELETE('/api/v1/admin/achievements/{achievement_id}', {
        params: { path: { achievement_id: id } },
      }),
    ),
  );
  const label = (code: string) => metrics.data?.find((m) => m.code === code)?.label ?? code;

  return (
    <section aria-label="Досягнення">
      <Editor
        key={editing?.id ?? 'new'}
        row={editing}
        onDone={() => {
          setEditing(null);
        }}
      />
      {patch.error ? <p role="alert">{patch.error.message}</p> : null}
      {remove.error ? <p role="alert">{remove.error.message}</p> : null}
      <Block
        title="Наявні досягнення"
        hint="Умови видачі та скільки людей уже отримали кожне. Отримане кимось не видаляється, а йде в архів."
      >
        <Loaded query={definitions}>
          {(rows) => (
            <Rows empty="Досягнень ще немає. Створіть перше у формі вище.">
              {rows.map((row) => (
                <li key={row.id} className="hn-row">
                  <span>
                    <strong>{row.title}</strong>
                    {row.archived ? ' · в архіві' : row.is_active ? '' : ' · вимкнене'}
                    <span className="hn-quiet block">
                      {CATEGORIES[row.category] ?? row.category} · {RARITY[row.rarity]} ·{' '}
                      {row.conditions
                        .map((c) => `${label(c.metric)} ≥ ${String(c.threshold)}`)
                        .join(', ')}{' '}
                      · отримали: {row.holders}
                    </span>
                  </span>
                  <Button
                    look="quiet"
                    aria-label={`Редагувати: ${row.title}`}
                    onClick={() => {
                      setEditing(row);
                    }}
                  >
                    Редагувати
                  </Button>
                  <Button
                    look="quiet"
                    aria-label={`${row.is_active ? 'Вимкнути' : 'Увімкнути'}: ${row.title}`}
                    onClick={() => {
                      patch.mutate({ id: row.id, body: { is_active: !row.is_active } });
                    }}
                  >
                    {row.is_active ? 'Вимкнути' : 'Увімкнути'}
                  </Button>
                  <Button
                    look="quiet"
                    aria-label={`${row.archived ? 'Повернути' : 'В архів'}: ${row.title}`}
                    onClick={() => {
                      if (row.archived) patch.mutate({ id: row.id, body: { archived: false } });
                      else remove.mutate(row.id);
                    }}
                  >
                    {row.archived ? 'Повернути' : row.holders ? 'В архів' : 'Видалити'}
                  </Button>
                </li>
              ))}
            </Rows>
          )}
        </Loaded>
      </Block>
      <AuthorTools definitions={definitions.data ?? []} />
    </section>
  );
}

function Editor({ row, onDone }: { row: Definition | null; onDone: () => void }) {
  const [form, setForm] = useState<Input>(() => ({
    code: row?.code ?? '',
    title: row?.title ?? '',
    description: row?.description ?? '',
    meaning: row?.meaning ?? '',
    category: row?.category ?? 'creativity',
    icon: (row?.icon ?? 'star') as NonNullable<Input['icon']>,
    rarity: row?.rarity ?? 'common',
    conditions: row?.conditions ?? [{ metric: 'works', threshold: 1 }],
    position: row?.position ?? 0,
    is_active: row?.is_active ?? true,
  }));
  const set = (patch: Partial<Input>) => {
    setForm({ ...form, ...patch });
  };
  const save = useAdminAction((body: Input) => {
    if (!row) return unwrap(api.POST('/api/v1/admin/achievements', { body }));
    // The code identifies a rule and is never changed.
    const changes = { ...body, code: undefined };
    return unwrap(
      api.PATCH('/api/v1/admin/achievements/{achievement_id}', {
        params: { path: { achievement_id: row.id } },
        body: changes,
      }),
    );
  });
  return (
    <AdminForm
      title={row ? `Редагування: ${row.title}` : 'Нове досягнення'}
      hint="Назвіть досягнення, опишіть його та задайте умови, за яких воно видається."
      submit={row ? 'Зберегти' : 'Створити'}
      action={save}
      onSubmit={() => {
        save.mutate(form, row ? { onSuccess: onDone } : {});
      }}
    >
      <TextField
        label="Назва"
        required
        maxLength={120}
        value={form.title}
        onChange={(e) => {
          set({ title: e.target.value });
        }}
      />
      <Helped
        about="код досягнення"
        text="Коротка службова назва латиницею, наприклад first_story. Після створення не міняється."
      >
        <TextField
          label="Код"
          hint="Латиницею, не змінюється"
          required
          disabled={row !== null}
          pattern="[a-z0-9_\-]{3,60}"
          value={form.code}
          onChange={(e) => {
            set({ code: e.target.value });
          }}
        />
      </Helped>
      <TextArea
        label="Опис"
        className="sm:col-span-2"
        rows={2}
        maxLength={500}
        value={form.description}
        onChange={(e) => {
          set({ description: e.target.value });
        }}
      />
      <TextArea
        label="Що означає"
        className="sm:col-span-2"
        rows={2}
        maxLength={600}
        value={form.meaning}
        onChange={(e) => {
          set({ meaning: e.target.value });
        }}
      />
      <Helped
        about="категорія"
        text="Розділ, у якому досягнення стоїть на сторінці автора. Можна обрати зі списку або вписати свою."
      >
        <TextField
          label="Категорія"
          list="hn-categories"
          required
          maxLength={40}
          value={form.category}
          onChange={(e) => {
            set({ category: e.target.value });
          }}
        />
      </Helped>
      <datalist id="hn-categories">
        {Object.entries(CATEGORIES).map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </datalist>
      <SelectField
        label="Значок"
        value={form.icon}
        onChange={(e) => {
          set({ icon: e.target.value as NonNullable<Input['icon']> });
        }}
      >
        {Object.keys(ICONS).map((icon) => (
          <option key={icon}>{icon}</option>
        ))}
      </SelectField>
      <SelectField
        label="Рідкісність"
        value={form.rarity}
        onChange={(e) => {
          set({ rarity: e.target.value as Definition['rarity'] });
        }}
      >
        {Object.entries(RARITY).map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </SelectField>
      <Helped about="порядок" text="Менше число стоїть вище в списку.">
        <TextField
          label="Порядок"
          type="number"
          min={0}
          value={form.position}
          onChange={(e) => {
            set({ position: Number(e.target.value) });
          }}
        />
      </Helped>
      <Conditions
        value={form.conditions}
        onChange={(conditions) => {
          set({ conditions });
        }}
      />
      {row ? (
        <Button look="quiet" className="justify-self-start" onClick={onDone}>
          Не редагувати
        </Button>
      ) : null}
    </AdminForm>
  );
}

/** Corrections for one author: take an achievement back, or count their work again. */
function AuthorTools({ definitions }: { definitions: Definition[] }) {
  const [author, setAuthor] = useState('');
  const [picked, setPicked] = useState('');
  const id = picked || (definitions[0]?.id ?? '');
  const revoke = useAdminAction((reason: string) =>
    unwrap(
      api.POST('/api/v1/admin/authors/{slug}/achievements/{achievement_id}/revoke', {
        params: { path: { slug: slugOf(author), achievement_id: id } },
        body: { reason },
      }),
    ),
  );
  const recount = useAdminAction(() =>
    unwrap(
      api.POST('/api/v1/admin/authors/{slug}/recount', {
        params: { path: { slug: slugOf(author) } },
      }),
    ),
  );
  return (
    <div className="grid min-w-0 gap-3 rounded-md border border-rule p-4 sm:grid-cols-2">
      <h3 className="sm:col-span-2">Виправлення для автора</h3>
      <p className="hn-quiet m-0 sm:col-span-2">
        Впишіть автора — зʼявляться кнопки «Перерахувати» та «Відкликати досягнення».
      </p>
      <Helped
        about="автор"
        text="Останнє слово з адреси профілю: у /authors/lesia це lesia. Можна з @ на початку."
      >
        <TextField
          label="Імʼя автора в адресі"
          value={author}
          onChange={(e) => {
            setAuthor(e.target.value);
          }}
        />
      </Helped>
      <SelectField
        label="Досягнення"
        value={id}
        onChange={(e) => {
          setPicked(e.target.value);
        }}
      >
        {definitions.map((row) => (
          <option key={row.id} value={row.id}>
            {row.title}
          </option>
        ))}
      </SelectField>
      <div className="flex min-w-0 flex-wrap gap-2 sm:col-span-2">
        {author.trim() ? (
          <>
            <Button
              look="secondary"
              busy={recount.isPending}
              onClick={() => {
                recount.mutate(undefined);
              }}
            >
              Перерахувати
            </Button>
            <WithReason
              label="Відкликати досягнення"
              name={author}
              busy={revoke.isPending}
              error={revoke.error}
              onConfirm={(reason) => {
                revoke.mutate(reason);
              }}
            />
          </>
        ) : null}
      </div>
      {recount.isSuccess ? <p role="status">Перераховано.</p> : null}
      {revoke.isSuccess ? <p role="status">Відкликано.</p> : null}
      {recount.error ? <p role="alert">{recount.error.message}</p> : null}
    </div>
  );
}
