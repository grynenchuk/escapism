import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { SelectField } from '@/shared/components/Field';
import { TextField } from '@/shared/components/TextField';
import { Helped } from '@/shared/components/Help';

import { slugOf, useAdminAction } from './admin';
import { AdminForm, Block, Loaded, Rows, WithReason } from './AdminParts';
import { day } from './labels';

type Template = components['schemas']['TemplateOut'];

const KINDS: Record<Template['kind'], string> = {
  winner: 'Переможець',
  place: 'Призер',
  finalist: 'Фіналіст',
  participant: 'Учасник',
  jury: 'Відзнака журі',
  honour: 'Почесна відзнака',
  achievement: 'Досягнення',
};

const STATUS = { issued: 'чинний', superseded: 'перевиданий', revoked: 'відкликаний' } as const;

export function Certificates() {
  const certificates = useQuery({
    queryKey: ['honours-admin', 'certificates'],
    queryFn: () =>
      unwrap(api.GET('/api/v1/admin/certificates', { params: { query: { limit: 100 } } })),
  });
  const templates = useQuery({
    queryKey: ['honours-admin', 'templates'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/certificate-templates')),
  });
  const reissue = useAdminAction((number: string) =>
    unwrap(
      api.POST('/api/v1/admin/certificates/{number}/reissue', { params: { path: { number } } }),
    ),
  );
  const revoke = useAdminAction(({ number, reason }: { number: string; reason: string }) =>
    unwrap(
      api.POST('/api/v1/admin/certificates/{number}/revoke', {
        params: { path: { number } },
        body: { reason },
      }),
    ),
  );
  return (
    <section aria-label="Сертифікати">
      <ForAchievement />
      {reissue.error ? <p role="alert">{reissue.error.message}</p> : null}
      <Block title="Видані сертифікати" hint="Номер відкриває диплом так, як його бачать інші.">
        <Loaded query={certificates}>
          {(page) => (
            <Rows empty="Сертифікатів ще немає.">
              {page.items.map(({ certificate: cert, revoke_reason }) => (
                <li key={cert.number} className="hn-row">
                  <span>
                    <Link to={`/certificates/${cert.number}`} className="underline">
                      {cert.number}
                    </Link>
                    <span className="hn-quiet block">
                      {cert.recipient} · {cert.title} · {day(cert.issued_at)} ·{' '}
                      {STATUS[cert.status]}
                      {revoke_reason ? `: ${revoke_reason}` : ''}
                    </span>
                  </span>
                  {cert.status === 'issued' ? (
                    <>
                      <Button
                        look="quiet"
                        aria-label={`Перевидати ${cert.number}`}
                        onClick={() => {
                          reissue.mutate(cert.number);
                        }}
                      >
                        Перевидати
                      </Button>
                      <WithReason
                        label="Відкликати"
                        name={cert.number}
                        busy={revoke.isPending}
                        error={revoke.variables?.number === cert.number ? revoke.error : null}
                        onConfirm={(reason) => {
                          revoke.mutate({ number: cert.number, reason });
                        }}
                      />
                    </>
                  ) : null}
                </li>
              ))}
            </Rows>
          )}
        </Loaded>
      </Block>
      <Block
        title="Шаблони"
        hint="Натисніть на вид, щоб змінити його. Зміни стосуються лише сертифікатів, виданих після збереження."
      >
        <Loaded query={templates}>
          {(rows) => (
            <>
              {rows.map((row) => (
                <details key={row.kind}>
                  <summary className="hn-check">{KINDS[row.kind]}</summary>
                  <TemplateForm row={row} />
                </details>
              ))}
            </>
          )}
        </Loaded>
      </Block>
    </section>
  );
}

function ForAchievement() {
  const definitions = useQuery({
    queryKey: ['honours-admin', 'achievements'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/achievements')),
  });
  const [author, setAuthor] = useState('');
  const [picked, setPicked] = useState('');
  const id = picked || (definitions.data?.[0]?.id ?? '');
  const issue = useAdminAction(() =>
    unwrap(
      api.POST('/api/v1/admin/certificates', {
        body: { author_slug: slugOf(author), achievement_id: id },
      }),
    ),
  );
  return (
    <AdminForm
      title="Сертифікат за досягнення"
      hint="Для автора, який уже має це досягнення."
      submit="Видати"
      action={issue}
      onSubmit={() => {
        issue.mutate(undefined);
      }}
    >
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
      <SelectField
        label="Досягнення"
        value={id}
        onChange={(e) => {
          setPicked(e.target.value);
        }}
      >
        {(definitions.data ?? []).map((row) => (
          <option key={row.id} value={row.id}>
            {row.title}
          </option>
        ))}
      </SelectField>
    </AdminForm>
  );
}

function TemplateForm({ row }: { row: Template }) {
  const [form, setForm] = useState(row);
  const save = useAdminAction(() => {
    const { kind, ...body } = form;
    return unwrap(
      api.PATCH('/api/v1/admin/certificate-templates/{kind}', {
        params: { path: { kind } },
        body,
      }),
    );
  });
  const field = (name: 'heading' | 'line' | 'signer_name' | 'signer_title', label: string) => (
    <TextField
      label={label}
      value={form[name]}
      onChange={(e) => {
        setForm({ ...form, [name]: e.target.value });
      }}
    />
  );
  return (
    <AdminForm
      title={`Шаблон: ${KINDS[row.kind]}`}
      submit="Зберегти шаблон"
      action={save}
      onSubmit={() => {
        save.mutate(undefined);
      }}
    >
      {field('heading', 'Заголовок')}
      {field('line', 'Рядок під заголовком')}
      {field('signer_name', 'Хто підписує')}
      {field('signer_title', 'Посада')}
      <TextField
        label="Колір акценту"
        type="color"
        value={form.accent}
        onChange={(e) => {
          setForm({ ...form, accent: e.target.value });
        }}
      />
    </AdminForm>
  );
}
