import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';

import { fieldError, Form, FormError, formValues } from '@/features/auth/AuthForm';
import { type Me, ME, SESSIONS, useMe, useSignOut } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';
import { TextField } from '@/shared/components/TextField';

const ROLE_NAMES: Record<string, string> = {
  reader: 'читач',
  author: 'автор',
  moderator: 'модератор',
  editor: 'редактор',
  administrator: 'адміністратор',
  super_administrator: 'головний адміністратор',
};

/** Only reached inside RequireAuth, so the person is known. */
export function AccountPage() {
  const me = useMe().data;
  const [params] = useSearchParams();
  if (!me) return null;
  return (
    <>
      <SheetRow note="Налаштування">
        <PageHeading title={me.alias} tab="Налаштування" />
        <p className="mt-2 text-quiet">
          {me.roles.map((role) => ROLE_NAMES[role] ?? role).join(', ')}
        </p>
        {params.get('welcome') ? (
          <div className="mt-6">
            <Notice tone="success" title="Вітаємо в Escapism!">
              Ми надіслали лист, щоб підтвердити адресу.
            </Notice>
          </div>
        ) : null}
      </SheetRow>
      <EmailSection me={me} />
      <ProfileSection me={me} />
      {me.has_password ? <PasswordSection /> : null}
      <SessionsSection />
      <LeaveSection me={me} />
    </>
  );
}

function Section({
  note,
  title,
  children,
}: {
  note: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <SheetRow note={note} className="mt-14">
      <section aria-label={title}>
        <h2 className="font-display text-2xl font-medium">{title}</h2>
        {children}
      </section>
    </SheetRow>
  );
}

function EmailSection({ me }: { me: Me }) {
  const resend = useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/auth/verify-email/resend')),
  });
  return (
    <Section note="Адреса" title="Електронна адреса">
      <p className="mt-3">{me.email}</p>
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

function ProfileSection({ me }: { me: Me }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (body: { alias: string; slug: string; is_public: boolean }) =>
      unwrap(api.PATCH('/api/v1/me', { body })),
    onSuccess: (updated) => {
      client.setQueryData(ME, updated);
    },
  });
  return (
    <Section note="Профіль" title="Профіль">
      <Form
        label="Профіль"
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
            className="mt-1 size-5 shrink-0 accent-margin"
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
    <Section note="Пароль" title="Пароль">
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
    <Section note="Пристрої" title="Де ти увійшов(-ла)">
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
              <div>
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
    <Section note="Вихід" title="Вийти або піти">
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
