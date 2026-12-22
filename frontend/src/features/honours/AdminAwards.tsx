import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { SelectField, TextArea } from '@/shared/components/Field';
import { TextField } from '@/shared/components/TextField';
import { Helped } from '@/shared/components/Help';

import { slugOf, useAdminAction } from './admin';
import { AdminForm, Block, Loaded, Rows, WithReason } from './AdminParts';
import { AWARD_KINDS, day } from './labels';

type Input = components['schemas']['AwardIn'];

const EMPTY: Input = {
  author_slug: '',
  kind: 'contribution',
  title: '',
  description: '',
  contest_slug: null,
  nomination: '',
  place: null,
  note: '',
  certificate: true,
};

export function Awards() {
  const awards = useQuery({
    queryKey: ['honours-admin', 'awards'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/awards', { params: { query: { limit: 100 } } })),
  });
  const [form, setForm] = useState<Input>(EMPTY);
  const set = (patch: Partial<Input>) => {
    setForm({ ...form, ...patch });
  };
  const grant = useAdminAction((body: Input) => unwrap(api.POST('/api/v1/admin/awards', { body })));
  const revoke = useAdminAction(({ id, reason }: { id: string; reason: string }) =>
    unwrap(
      api.POST('/api/v1/admin/awards/{award_id}/revoke', {
        params: { path: { award_id: id } },
        body: { reason },
      }),
    ),
  );
  return (
    <section aria-label="Нагороди">
      <AdminForm
        title="Присудити нагороду"
        hint="Заповніть, кому та за що. Обовʼязкові лише автор, вид і назва (для призера ще й місце)."
        submit="Присудити"
        action={grant}
        onSubmit={() => {
          grant.mutate(
            { ...form, author_slug: slugOf(form.author_slug) },
            {
              onSuccess: () => {
                setForm(EMPTY);
              },
            },
          );
        }}
      >
        <Helped
          about="автор"
          text="Останнє слово з адреси профілю: у /authors/lesia це lesia. Можна з @ на початку."
        >
          <TextField
            label="Імʼя автора в адресі"
            required
            value={form.author_slug}
            onChange={(e) => {
              set({ author_slug: e.target.value });
            }}
          />
        </Helped>
        <SelectField
          label="Вид"
          value={form.kind}
          onChange={(e) => {
            set({ kind: e.target.value as Input['kind'] });
          }}
        >
          {Object.entries(AWARD_KINDS).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Назва нагороди"
          required
          minLength={3}
          maxLength={200}
          value={form.title}
          onChange={(e) => {
            set({ title: e.target.value });
          }}
        />
        <Helped
          about="адреса конкурсу"
          text="Останнє слово з адреси конкурсу. Тоді нагорода посилатиметься на нього."
        >
          <TextField
            label="Адреса конкурсу"
            hint="Необовʼязково"
            value={form.contest_slug ?? ''}
            onChange={(e) => {
              set({ contest_slug: e.target.value.trim() || null });
            }}
          />
        </Helped>
        <TextField
          label="Номінація"
          maxLength={120}
          value={form.nomination}
          onChange={(e) => {
            set({ nomination: e.target.value });
          }}
        />
        <TextField
          label="Місце"
          type="number"
          min={1}
          max={100}
          required={form.kind === 'place'}
          value={form.place ?? ''}
          onChange={(e) => {
            set({ place: e.target.value ? Number(e.target.value) : null });
          }}
        />
        <TextArea
          label="Опис"
          rows={2}
          maxLength={1000}
          value={form.description}
          onChange={(e) => {
            set({ description: e.target.value });
          }}
        />
        <TextArea
          label="Примітка"
          rows={2}
          maxLength={500}
          value={form.note}
          onChange={(e) => {
            set({ note: e.target.value });
          }}
        />
        <label className="hn-check sm:col-span-2">
          <input
            type="checkbox"
            checked={form.certificate}
            onChange={(e) => {
              set({ certificate: e.target.checked });
            }}
          />
          Видати сертифікат
        </label>
      </AdminForm>
      <Block title="Присуджені" hint="Останні нагороди: кому, за що та чи чинні вони.">
        <Loaded query={awards}>
          {(page) => (
            <Rows empty="Нагород ще не присуджували.">
              {page.items.map(({ award, author_alias, author_slug, revoke_reason }) => (
                <li key={award.id} className="hn-row">
                  <span>
                    <strong>{award.title}</strong> ·{' '}
                    <Link to={`/authors/${author_slug}`} className="underline">
                      {author_alias}
                    </Link>
                    <span className="hn-quiet block">
                      {[AWARD_KINDS[award.kind], award.contest_title, day(award.created_at)]
                        .filter(Boolean)
                        .join(' · ')}
                      {award.status === 'revoked' ? ` · відкликана: ${revoke_reason ?? ''}` : ''}
                    </span>
                  </span>
                  {award.certificate ? (
                    <Link to={`/certificates/${award.certificate}`} className="underline">
                      Сертифікат
                    </Link>
                  ) : null}
                  {award.status === 'confirmed' ? (
                    <WithReason
                      label="Відкликати"
                      name={`${award.title}, ${author_alias}`}
                      busy={revoke.isPending}
                      error={revoke.variables?.id === award.id ? revoke.error : null}
                      onConfirm={(reason) => {
                        revoke.mutate({ id: award.id, reason });
                      }}
                    />
                  ) : null}
                </li>
              ))}
            </Rows>
          )}
        </Loaded>
      </Block>
    </section>
  );
}
