import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { SelectField, TextArea } from '@/shared/components/Field';
import { TextField } from '@/shared/components/TextField';
import { Helped } from '@/shared/components/Help';

import { slugOf, useAdminAction } from './admin';
import { AdminForm, Block, Conditions, Loaded, Rows, WithReason } from './AdminParts';
import { day } from './labels';

type Title = components['schemas']['TitleOut'];
type Input = components['schemas']['TitleIn'];

const KINDS: Record<Title['kind'], string> = {
  rank: 'Ранг (видається за умовами)',
  honorary: 'Почесний (вручну)',
  status: 'Статус (вручну)',
};

export function Titles() {
  const titles = useQuery({
    queryKey: ['honours-admin', 'titles'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/titles')),
  });
  const holders = useQuery({
    queryKey: ['honours-admin', 'holders'],
    queryFn: () =>
      unwrap(api.GET('/api/v1/admin/user-titles', { params: { query: { limit: 100 } } })),
  });
  const [editing, setEditing] = useState<Title | null>(null);
  const revoke = useAdminAction(({ id, reason }: { id: string; reason: string }) =>
    unwrap(
      api.POST('/api/v1/admin/user-titles/{grant_id}/revoke', {
        params: { path: { grant_id: id } },
        body: { reason },
      }),
    ),
  );
  return (
    <section aria-label="Титули">
      <Editor
        key={editing?.id ?? 'new'}
        row={editing}
        onDone={() => {
          setEditing(null);
        }}
      />
      <Loaded query={titles}>
        {(rows) => (
          <>
            <Block
              title="Наявні титули"
              hint="Усе, що можна отримати. Вимкнений титул не видається."
            >
              <Rows empty="Титулів ще немає. Створіть перший у формі вище.">
                {rows.map((row) => (
                  <li key={row.id} className="hn-row">
                    <span>
                      <strong>{row.name}</strong>
                      {row.is_active ? '' : ' · вимкнений'}
                      <span className="hn-quiet block">
                        {KINDS[row.kind]} · пріоритет {row.priority}
                        {row.duration_days ? ` · на ${String(row.duration_days)} дн.` : ''}
                      </span>
                    </span>
                    <Button
                      look="quiet"
                      aria-label={`Редагувати: ${row.name}`}
                      onClick={() => {
                        setEditing(row);
                      }}
                    >
                      Редагувати
                    </Button>
                  </li>
                ))}
              </Rows>
            </Block>
            <Grant titles={rows.filter((row) => row.is_active)} />
          </>
        )}
      </Loaded>
      <Block title="Кому видано" hint="Хто має титул, з якого часу та за що.">
        <Loaded query={holders}>
          {(page) => (
            <Rows empty="Титулів ще нікому не видавали.">
              {page.items.map((row) => (
                <li key={row.id} className="hn-row">
                  <span>
                    <strong>{row.title.name}</strong> · {row.author_alias}
                    <span className="hn-quiet block">
                      з {day(row.title.granted_at)}
                      {row.title.expires_at ? ` до ${day(row.title.expires_at)}` : ''}
                      {row.reason ? ` · ${row.reason}` : ''}
                      {row.revoked_at ? ` · відкликаний: ${row.revoke_reason ?? ''}` : ''}
                    </span>
                  </span>
                  {row.revoked_at ? null : (
                    <WithReason
                      label="Відкликати"
                      name={`${row.title.name}, ${row.author_alias}`}
                      busy={revoke.isPending}
                      error={revoke.variables?.id === row.id ? revoke.error : null}
                      onConfirm={(reason) => {
                        revoke.mutate({ id: row.id, reason });
                      }}
                    />
                  )}
                </li>
              ))}
            </Rows>
          )}
        </Loaded>
      </Block>
    </section>
  );
}

function Editor({ row, onDone }: { row: Title | null; onDone: () => void }) {
  const [form, setForm] = useState<Input>(() => ({
    code: row?.code ?? '',
    name: row?.name ?? '',
    description: row?.description ?? '',
    kind: row?.kind ?? 'honorary',
    priority: row?.priority ?? 0,
    conditions: row?.conditions ?? [],
    duration_days: row?.duration_days ?? null,
    is_active: row?.is_active ?? true,
  }));
  const set = (patch: Partial<Input>) => {
    setForm({ ...form, ...patch });
  };
  const save = useAdminAction((body: Input) => {
    if (!row) return unwrap(api.POST('/api/v1/admin/titles', { body }));
    // The code and the kind of a title are never changed.
    const changes = { ...body, code: undefined, kind: undefined };
    return unwrap(
      api.PATCH('/api/v1/admin/titles/{title_id}', {
        params: { path: { title_id: row.id } },
        body: changes,
      }),
    );
  });
  return (
    <AdminForm
      title={row ? `Редагування: ${row.name}` : 'Новий титул'}
      hint="Сам титул ще нікому не видається (крім рангу, який приходить за умовами)."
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
        value={form.name}
        onChange={(e) => {
          set({ name: e.target.value });
        }}
      />
      <Helped
        about="код титулу"
        text="Коротка службова назва латиницею. Після створення не міняється."
      >
        <TextField
          label="Код"
          required
          disabled={row !== null}
          pattern="[a-z0-9_\-]{3,60}"
          value={form.code}
          onChange={(e) => {
            set({ code: e.target.value });
          }}
        />
      </Helped>
      <Helped
        about="вид титулу"
        text="Ранг видається сам за умовами. Почесний і статус — лише вручну. Після створення не міняється."
      >
        <SelectField
          label="Вид"
          disabled={row !== null}
          value={form.kind}
          onChange={(e) => {
            set({ kind: e.target.value as Title['kind'] });
          }}
        >
          {Object.entries(KINDS).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </SelectField>
      </Helped>
      <TextField
        label="Пріоритет"
        hint="Більший показується першим"
        type="number"
        min={0}
        value={form.priority}
        onChange={(e) => {
          set({ priority: Number(e.target.value) });
        }}
      />
      <TextField
        label="Строк у днях"
        hint="Порожньо — назавжди"
        type="number"
        min={1}
        value={form.duration_days ?? ''}
        onChange={(e) => {
          set({ duration_days: e.target.value ? Number(e.target.value) : null });
        }}
      />
      <TextArea
        label="Опис"
        rows={2}
        maxLength={500}
        value={form.description}
        onChange={(e) => {
          set({ description: e.target.value });
        }}
      />
      {form.kind === 'rank' ? (
        <Conditions
          value={form.conditions ?? []}
          onChange={(conditions) => {
            set({ conditions });
          }}
        />
      ) : null}
      <label className="hn-check sm:col-span-2">
        <input
          type="checkbox"
          checked={form.is_active}
          onChange={(e) => {
            set({ is_active: e.target.checked });
          }}
        />
        Увімкнений
      </label>
      {row ? (
        <Button look="quiet" className="justify-self-start" onClick={onDone}>
          Не редагувати
        </Button>
      ) : null}
    </AdminForm>
  );
}

function Grant({ titles }: { titles: Title[] }) {
  const [picked, setPicked] = useState('');
  const [author, setAuthor] = useState('');
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState('');
  const [primary, setPrimary] = useState(false);
  const id = picked || (titles[0]?.id ?? '');
  const grant = useAdminAction(() =>
    unwrap(
      api.POST('/api/v1/admin/titles/{title_id}/grant', {
        params: { path: { title_id: id } },
        body: {
          author_slug: slugOf(author),
          reason,
          expires_at: until ? new Date(`${until}T23:59:59`).toISOString() : null,
          primary,
        },
      }),
    ),
  );
  return (
    <AdminForm
      title="Видати титул"
      hint="Людина отримає сповіщення з тим, що ви напишете в полі «За що»."
      submit="Видати"
      action={grant}
      onSubmit={() => {
        grant.mutate(undefined);
      }}
    >
      <SelectField
        label="Титул"
        value={id}
        onChange={(e) => {
          setPicked(e.target.value);
        }}
      >
        {titles.map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
          </option>
        ))}
      </SelectField>
      <Helped
        about="автор"
        text="Останнє слово з адреси профілю: у /authors/lesia це lesia. Можна з @ на початку."
      >
        <TextField
          label="Імʼя автора в адресі"
          required
          value={author}
          onChange={(e) => {
            setAuthor(e.target.value);
          }}
        />
      </Helped>
      <TextField
        label="За що"
        required
        minLength={3}
        maxLength={500}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
        }}
      />
      <TextField
        label="Діє до"
        type="date"
        value={until}
        onChange={(e) => {
          setUntil(e.target.value);
        }}
      />
      <Helped about="основний титул" text="Основний показується біля імені автора першим.">
        <label className="hn-check sm:col-span-2">
          <input
            type="checkbox"
            checked={primary}
            onChange={(e) => {
              setPrimary(e.target.checked);
            }}
          />
          Зробити основним
        </label>
      </Helped>
    </AdminForm>
  );
}
