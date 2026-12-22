import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { Data, Panel } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { TextArea } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';
import { askConfirm } from '@/shared/popups/popups';

type Support = components['schemas']['SupportOut'];
type Method = components['schemas']['SupportMethodIn'] & { key: string };

const MOST = 20;

export function SupportAdminPage() {
  const page = useAdminData(['support'], () => unwrap(api.GET('/api/v1/admin/support')));
  return (
    <Panel
      title="Сторінка «Підтримати»"
      hint="Сайт не приймає платежів: реквізити показуються лише як текст, який можна скопіювати."
      actions={
        <Link className="adm-link" to="/support">
          Переглянути сторінку
        </Link>
      }
    >
      <Data query={page}>{(data) => <Editor initial={data} />}</Data>
    </Panel>
  );
}

const editable = (page: Support): Method[] =>
  page.methods.map(({ id, ...method }) => ({ ...method, key: id }));

const sent = ({ name, description, url, details, hidden }: Method) => ({
  name,
  description,
  url,
  details,
  hidden,
});

/** The whole page is edited here and saved at once, in the order shown. */
function Editor({ initial }: { initial: Support }) {
  const client = useQueryClient();
  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const [methods, setMethods] = useState(() => editable(initial));
  const [added, setAdded] = useState(0);
  const save = useAdminChange(async () => {
    await unwrap(
      api.PUT('/api/v1/admin/support', {
        body: { title, body, methods: methods.map(sent) },
      }),
    );
    await client.invalidateQueries({ queryKey: ['support'] });
  });
  const change = (key: string, patch: Partial<Method>) => {
    save.reset();
    setMethods((all) => all.map((one) => (one.key === key ? { ...one, ...patch } : one)));
  };
  const move = (at: number, by: -1 | 1) => {
    save.reset();
    setMethods((all) => {
      const next = [...all];
      const [taken] = next.splice(at, 1);
      if (taken) next.splice(at + by, 0, taken);
      return next;
    });
  };
  return (
    <form
      className="grid max-w-3xl gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <TextField
        label="Заголовок"
        required
        maxLength={120}
        value={title}
        onChange={(event) => {
          save.reset();
          setTitle(event.target.value);
        }}
      />
      <TextArea
        label="Текст"
        hint="Навіщо підтримка і на що вона піде. Абзаци зберігаються."
        rows={6}
        maxLength={5000}
        value={body}
        onChange={(event) => {
          save.reset();
          setBody(event.target.value);
        }}
      />
      <h3 className="font-medium">Способи підтримки</h3>
      {methods.length ? null : (
        <p className="adm-note">Ще жодного. Читачі бачать, що способи готуються.</p>
      )}
      <ol className="grid gap-4">
        {methods.map((method, at) => {
          const name = method.name || `спосіб ${String(at + 1)}`;
          return (
            <li key={method.key}>
              <fieldset className="grid min-w-0 gap-3 rounded-sm border border-rule p-3">
                <legend className="px-1 font-medium">
                  {name}
                  {method.hidden ? ' · приховано' : ''}
                </legend>
                <TextField
                  label="Назва"
                  required
                  maxLength={80}
                  value={method.name}
                  onChange={(event) => {
                    change(method.key, { name: event.target.value });
                  }}
                />
                <TextArea
                  label="Опис"
                  rows={2}
                  maxLength={1000}
                  value={method.description}
                  onChange={(event) => {
                    change(method.key, { description: event.target.value });
                  }}
                />
                <TextField
                  label="Посилання"
                  type="url"
                  hint="Починається з https://"
                  maxLength={500}
                  value={method.url}
                  onChange={(event) => {
                    change(method.key, { url: event.target.value });
                  }}
                />
                <TextArea
                  label="Реквізити"
                  hint="Показуються як текст із кнопкою «Копіювати»."
                  rows={2}
                  maxLength={1000}
                  value={method.details}
                  onChange={(event) => {
                    change(method.key, { details: event.target.value });
                  }}
                />
                <label className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={method.hidden}
                    onChange={(event) => {
                      change(method.key, { hidden: event.target.checked });
                    }}
                  />
                  Приховати від читачів
                </label>
                <div className="adm-actions">
                  <Button
                    look="quiet"
                    aria-label={`Вище: ${name}`}
                    disabled={at === 0}
                    onClick={() => {
                      move(at, -1);
                    }}
                  >
                    <ArrowUp aria-hidden="true" size={16} />
                  </Button>
                  <Button
                    look="quiet"
                    aria-label={`Нижче: ${name}`}
                    disabled={at === methods.length - 1}
                    onClick={() => {
                      move(at, 1);
                    }}
                  >
                    <ArrowDown aria-hidden="true" size={16} />
                  </Button>
                  <Button
                    look="quiet"
                    aria-label={`Видалити: ${name}`}
                    onClick={() => {
                      void askConfirm({
                        title: `Видалити «${name}»?`,
                        message: 'Зникне після збереження сторінки.',
                        confirmLabel: 'Видалити',
                        danger: true,
                      }).then((yes) => {
                        if (!yes) return;
                        save.reset();
                        setMethods((all) => all.filter((one) => one.key !== method.key));
                      });
                    }}
                  >
                    <Trash2 aria-hidden="true" size={16} />
                  </Button>
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>
      <Button
        look="secondary"
        className="justify-self-start"
        disabled={methods.length >= MOST}
        onClick={() => {
          save.reset();
          setAdded(added + 1);
          setMethods((all) => [
            ...all,
            {
              key: `new-${String(added)}`,
              name: '',
              description: '',
              url: '',
              details: '',
              hidden: false,
            },
          ]);
        }}
      >
        <Plus aria-hidden="true" size={16} /> Додати спосіб
      </Button>
      {save.error ? <Notice tone="error" title={save.error.message} /> : null}
      {save.isSuccess ? <Notice tone="success" title="Сторінку збережено" /> : null}
      <Button type="submit" busy={save.isPending} className="justify-self-start">
        Зберегти сторінку
      </Button>
    </form>
  );
}
