import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { count } from '@/features/admin/format';
import { Choice, Confirm, Data, Panel, Table } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

type Category = components['schemas']['AdminCategory'];

export function CategoriesPage() {
  const categories = useAdminData(['categories'], () =>
    unwrap(api.GET('/api/v1/admin/categories')),
  );
  return (
    <Data query={categories}>
      {(all) => (
        <>
          <NewCategory all={all} />
          <Panel title="Категорії" hint="Видалити можна лише порожню категорію без підкатегорій.">
            <Table<Category>
              label="Категорії"
              rows={tree(all)}
              rowKey={(one) => one.id}
              empty="Категорій ще немає."
              columns={[
                {
                  head: 'Назва',
                  cell: (one) => (
                    <span className={one.parent_id ? 'adm-child' : 'font-medium'}>
                      {one.label}
                      {one.parent_id ? (
                        <span className="adm-sub">
                          у «{all.find((other) => other.id === one.parent_id)?.label}»
                        </span>
                      ) : null}
                    </span>
                  ),
                },
                { head: 'Творів', numeric: true, cell: (one) => count(one.works) },
                { head: 'Дії', cell: (one) => <Actions category={one} all={all} /> },
              ]}
            />
          </Panel>
        </>
      )}
    </Data>
  );
}

/** Each category followed by those inside it. */
function tree(all: Category[]): Category[] {
  const known = new Set(all.map((one) => one.id));
  const branch = (one: Category): Category[] => [
    one,
    ...all.filter((other) => other.parent_id === one.id).flatMap(branch),
  ];
  return all.filter((one) => !one.parent_id || !known.has(one.parent_id)).flatMap(branch);
}

function NewCategory({ all }: { all: Category[] }) {
  const [label, setLabel] = useState('');
  const [parent, setParent] = useState('');
  const add = useAdminChange(async () => {
    await unwrap(
      api.POST('/api/v1/admin/categories', { body: { label, parent_id: parent || null } }),
    );
    setLabel('');
  });
  return (
    <Panel title="Нова категорія">
      <form
        className="adm-actions"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate();
        }}
      >
        <TextField
          label="Назва"
          required
          minLength={2}
          maxLength={100}
          value={label}
          onChange={(event) => {
            setLabel(event.target.value);
          }}
        />
        <Choice
          label="Усередині"
          value={parent}
          options={[
            ['', 'Верхній рівень'],
            ...all.filter((one) => !one.parent_id).map((one) => [one.id, one.label] as const),
          ]}
          onChange={setParent}
        />
        <Button type="submit" busy={add.isPending}>
          <Plus aria-hidden="true" size={16} /> Додати категорію
        </Button>
      </form>
      {add.error ? <Notice tone="error" title={add.error.message} /> : null}
    </Panel>
  );
}

function Actions({ category, all }: { category: Category; all: Category[] }) {
  const [name, setName] = useState<string | null>(null);
  const path = { params: { path: { category_id: category.id } } };
  const rename = useAdminChange(async (label: string) => {
    await unwrap(api.PATCH('/api/v1/admin/categories/{category_id}', { ...path, body: { label } }));
    setName(null);
  });
  const remove = useAdminChange(() =>
    unwrap(api.DELETE('/api/v1/admin/categories/{category_id}', path)),
  );
  const empty = category.works === 0 && !all.some((one) => one.parent_id === category.id);
  const failed = rename.error ?? remove.error;

  return (
    <div className="adm-actions">
      {name === null ? (
        <Button
          look="secondary"
          aria-label={`Перейменувати: ${category.label}`}
          onClick={() => {
            setName(category.label);
          }}
        >
          <Pencil aria-hidden="true" size={16} /> Перейменувати
        </Button>
      ) : (
        <form
          className="adm-actions"
          onSubmit={(event) => {
            event.preventDefault();
            rename.mutate(name);
          }}
        >
          <TextField
            label="Нова назва"
            required
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
          <Button type="submit" busy={rename.isPending}>
            Зберегти
          </Button>
          <Button
            look="quiet"
            onClick={() => {
              setName(null);
            }}
          >
            Скасувати
          </Button>
        </form>
      )}
      {empty && !category.fixed ? (
        <Confirm
          label="Видалити"
          question={`Видалити категорію «${category.label}»?`}
          busy={remove.isPending}
          onConfirm={() => {
            remove.mutate();
          }}
        />
      ) : null}
      {failed ? <Notice tone="error" title={failed.message} /> : null}
    </div>
  );
}
