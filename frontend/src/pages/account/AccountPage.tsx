import '../auth/auth.css';
import './account.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { fieldError, Form, FormError, formValues } from '@/features/auth/AuthForm';
import { type Me, ME, SESSIONS, useMe, useSignOut } from '@/features/auth/session';
import { useReveal } from '@/pages/public/home/motion';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { SheetRow } from '@/shared/components/Sheet';
import { TextField } from '@/shared/components/TextField';

import { AccountCover } from './AccountCover';

const ROLE_NAMES: Record<string, string> = {
  reader: 'читач',
  author: 'автор',
  moderator: 'модератор',
  editor: 'редактор',
  administrator: 'адміністратор',
  super_administrator: 'головний адміністратор',
};

type Draft = Record<string, string> | null;

/** Only reached inside RequireAuth, so the person is known. */
export function AccountPage() {
  const me = useMe().data;
  const [params] = useSearchParams();
  // What is typed in the profile form, shown on the cover before it is saved.
  const [draft, setDraft] = useState<Draft>(null);
  if (!me) return null;
  const welcome = Boolean(params.get('welcome'));
  return (
    <SheetRow note="Мій аркуш">
      <title>Налаштування · Escapism</title>
      <AccountCover
        alias={draft?.['alias'] ?? me.alias}
        slug={draft?.['slug'] ?? me.slug}
        open={draft ? draft['is_public'] === 'yes' : me.is_public}
        roles={me.roles.map((role) => ROLE_NAMES[role] ?? role).join(', ')}
        emailConfirmed={me.email_verified}
        welcome={welcome}
      />
      {welcome ? (
        <div className="mt-6">
          <Notice tone="success" title="Вітаємо в Escapism!">
            Ми надіслали лист, щоб підтвердити адресу.
          </Notice>
        </div>
      ) : null}
      <div className="account-pages">
        <div className="account-column">
          <ProfileSection me={me} onDraft={setDraft} />
          {me.has_password ? <PasswordSection /> : null}
        </div>
        <div className="account-column">
          <EmailSection me={me} />
          <SessionsSection />
        </div>
        <div className="account-wide">
          <LeaveSection me={me} />
        </div>
      </div>
    </SheetRow>
  );
}

function Section({
  number,
  title,
  danger = false,
  children,
}: {
  number: string;
  title: string;
  danger?: boolean;
  children: React.ReactNode;
}) {
  const { ref, shown } = useReveal<HTMLElement>();
  return (
    <section
      ref={ref}
      aria-label={title}
      className={`auth-card account-card ${danger ? 'account-danger' : ''} ${shown ? 'is-shown' : ''}`}
    >
      <span aria-hidden="true" className="account-number">
        {number}
      </span>
      <h2 className="pr-16 font-display text-2xl font-medium">{title}</h2>
      {children}
    </section>
  );
}

function EmailSection({ me }: { me: Me }) {
  const resend = useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/auth/verify-email/resend')),
  });
  return (
    <Section number="03" title="Електронна адреса">
      <p className="mt-3 break-words">{me.email}</p>
      <div className="mt-4">
        {me.email_verified ? (
          <p className="text-quiet">
            Підтверджено{me.has_google ? ', вхід через Google увімкнено' : ''}.
          </p>
        ) : resend.isSuccess ? (
          <Notice tone="success" title="Лист надіслано. Посилання діє три дні." />
        ) : (
          <div className="grid gap-4">
            <Notice tone="warning" title="Адресу ще не підтверджено.">
              Відкрий посилання з листа, який ми надіслали після реєстрації.
            </Notice>
            <FormError error={resend.error} />
            <div>
              <Button
                look="secondary"
                busy={resend.isPending}
                onClick={() => {
                  resend.mutate();
                }}
              >
                Надіслати лист ще раз
              </Button>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

function ProfileSection({ me, onDraft }: { me: Me; onDraft: (draft: Draft) => void }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (body: { alias: string; slug: string; is_public: boolean }) =>
      unwrap(api.PATCH('/api/v1/me', { body })),
    onSuccess: (updated) => {
      client.setQueryData(ME, updated);
      // The server may tidy what was typed; the cover shows what was saved.
      onDraft(null);
    },
  });
  return (
    <Section number="01" title="Профіль">
      <Form
        label="Профіль"
        onValues={onDraft}
        onSubmit={(event) => {
          const values = formValues(event);
          save.mutate({
            alias: values['alias'] ?? '',
            slug: values['slug'] ?? '',
            is_public: values['is_public'] === 'yes',
          });
        }}
      >
        <TextField
          label="Псевдонім"
          name="alias"
          defaultValue={me.alias}
          maxLength={60}
          required
          error={fieldError(save.error, 'alias')}
        />
        <TextField
          label="Адреса сторінки"
          name="slug"
          defaultValue={me.slug}
          maxLength={40}
          hint="Латинські літери, цифри, дефіси. Так виглядатиме посилання на тебе."
          error={fieldError(save.error, 'slug')}
        />
        <label className="flex items-start gap-3">
          <input
            name="is_public"
            value="yes"
            type="checkbox"
            defaultChecked={me.is_public}
            className="account-switch"
          />
          <span>
            Відкритий профіль
            <span className="mt-1 block text-sm text-quiet">
              Тоді тебе бачать інші, а ти можеш публікувати твори й коментувати.
            </span>
          </span>
        </label>
        <FormError error={save.error} />
        {save.isSuccess ? <Notice tone="success" title="Збережено." /> : null}
        <div>
          <Button type="submit" busy={save.isPending}>
            Зберегти профіль
          </Button>
        </div>
      </Form>
    </Section>
  );
}

function PasswordSection() {
  const change = useMutation({
    mutationFn: (body: { current: string; new: string }) =>
      unwrap(api.POST('/api/v1/me/password', { body })),
  });
  const client = useQueryClient();
  return (
    <Section number="02" title="Пароль">
      <Form
        label="Зміна пароля"
        onSubmit={(event) => {
          const form = event.currentTarget;
          const values = formValues(event);
          change.mutate(
            { current: values['current'] ?? '', new: values['new'] ?? '' },
            {
              onSuccess: () => {
                form.reset();
                void client.invalidateQueries({ queryKey: SESSIONS });
              },
            },
          );
        }}
      >
        <TextField
          label="Поточний пароль"
          name="current"
          type="password"
          autoComplete="current-password"
          error={fieldError(change.error, 'current')}
        />
        <TextField
          label="Новий пароль"
          name="new"
          type="password"
          autoComplete="new-password"
          minLength={10}
          hint="Щонайменше 10 символів. Інші пристрої вийдуть з облікового запису."
          error={fieldError(change.error, 'new')}
        />
        <FormError error={change.error} />
        {change.isSuccess ? <Notice tone="success" title="Пароль змінено." /> : null}
        <div>
          <Button type="submit" busy={change.isPending}>
            Змінити пароль
          </Button>
        </div>
      </Form>
    </Section>
  );
}

function describeDevice(agent: string): string {
  if (!agent) return 'Невідомий пристрій';
  const browser = /Firefox/.exec(agent)
    ? 'Firefox'
    : /Edg\//.exec(agent)
      ? 'Edge'
      : /Chrome/.exec(agent)
        ? 'Chrome'
        : /Safari/.exec(agent)
          ? 'Safari'
          : 'Браузер';
  const system = /Android/.exec(agent)
    ? 'Android'
    : /iPhone|iPad/.exec(agent)
      ? 'iOS'
      : /Windows/.exec(agent)
        ? 'Windows'
        : /Mac OS/.exec(agent)
          ? 'macOS'
          : /Linux/.exec(agent)
            ? 'Linux'
            : '';
  return system ? `${browser}, ${system}` : browser;
}

const when = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'medium', timeStyle: 'short' });

function SessionsSection() {
  const client = useQueryClient();
  const sessions = useQuery({
    queryKey: SESSIONS,
    queryFn: () => unwrap(api.GET('/api/v1/me/sessions')),
  });
  const end = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE('/api/v1/me/sessions/{session_id}', { params: { path: { session_id: id } } }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: SESSIONS }),
  });

  return (
    <Section number="04" title="Де ти увійшов(-ла)">
      {sessions.isPending ? (
        <p role="status" className="mt-4 text-quiet">
          Завантажуємо…
        </p>
      ) : sessions.isError ? (
        <div className="mt-4">
          <Notice tone="error" title={sessions.error.message} />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-rule border-y border-rule">
          {sessions.data.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span aria-hidden="true" className="account-device">
                {/Android|iPhone|iPad/.test(item.user_agent) ? (
                  <Smartphone className="size-5" />
                ) : (
                  <Monitor className="size-5" />
                )}
              </span>
              <div className="min-w-0 grow">
                <p className="font-medium">
                  {describeDevice(item.user_agent)}
                  {item.current ? (
                    <span className="ml-2 text-sm text-margin">цей пристрій</span>
                  ) : null}
                </p>
                <p className="text-sm text-quiet">
                  Востаннє: {when.format(new Date(item.last_seen_at))}
                </p>
              </div>
              {item.current ? null : (
                <Button
                  look="quiet"
                  busy={end.isPending && end.variables === item.id}
                  onClick={() => {
                    end.mutate(item.id);
                  }}
                >
                  Завершити
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <FormError error={end.error} />
    </Section>
  );
}

function LeaveSection({ me }: { me: Me }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const leave = () => {
    client.clear();
    client.setQueryData(ME, null);
    void navigate('/');
  };
  const deactivate = useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/me/deactivate')),
    onSuccess: leave,
  });
  const remove = useMutation({
    mutationFn: (email: string) => unwrap(api.DELETE('/api/v1/me', { body: { email } })),
    onSuccess: leave,
  });

  return (
    <Section number="05" title="Вийти або піти" danger>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          look="secondary"
          busy={signOut.isPending}
          onClick={() => {
            signOut.mutate(undefined, {
              onSettled: () => {
                void navigate('/');
              },
            });
          }}
        >
          Вийти
        </Button>
        <Button
          look="quiet"
          busy={deactivate.isPending}
          onClick={() => {
            deactivate.mutate();
          }}
        >
          Призупинити обліковий запис
        </Button>
      </div>
      <p className="mt-3 max-w-prose text-sm text-quiet">
        Призупинений профіль ніхто не бачить. Щоб повернутися, просто увійди знову.
      </p>
      <FormError error={deactivate.error} />

      <h3 className="mt-10 font-medium">Видалити назавжди</h3>
      <p className="mt-2 max-w-prose text-quiet">
        Разом з обліковим записом зникнуть твої твори, коментарі й закладки. Повернути їх буде
        неможливо.
      </p>
      <Form
        label="Видалення облікового запису"
        onSubmit={(event) => {
          remove.mutate(formValues(event)['email'] ?? '');
        }}
      >
        <TextField
          label={`Щоб підтвердити, введи свою адресу: ${me.email}`}
          name="email"
          type="email"
          autoComplete="off"
          error={remove.error ? remove.error.message : undefined}
        />
        <div>
          <Button type="submit" busy={remove.isPending}>
            Видалити обліковий запис
          </Button>
        </div>
      </Form>
    </Section>
  );
}
