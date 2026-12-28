import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { fieldError, Form, FormError, formValues } from '@/features/auth/AuthForm';
import { forgetInvite, inviteFrom } from '@/features/auth/invite';
import { googleSignInUrl, useRegister } from '@/features/auth/session';
import { sparks } from '@/features/economy/api';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';
import { TextField } from '@/shared/components/TextField';

import { AuthSpread, GoogleLink, TitleSheet } from './AuthSheets';

export function RegisterPage() {
  const register = useRegister();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [invite] = useState(() => inviteFrom(params));
  // A link that no longer works is not worth a word: signing up is the same without it.
  const inviter = useQuery({
    queryKey: ['invitation', invite],
    queryFn: () =>
      unwrap(api.GET('/api/v1/invitations/{code}', { params: { path: { code: invite ?? '' } } })),
    enabled: Boolean(invite),
    retry: false,
  });
  const terms = useId();
  const visible = useId();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const termsError = fieldError(register.error, 'accept_terms');

  return (
    <SheetRow className="auth-row" note="Новий аркуш">
      <PageHeading title="Реєстрація" />
      <p className="mt-4 max-w-prose text-quiet">
        Відкритий профіль бачать інші: тебе знаходять у «Людях», а ти публікуєш твори й коментуєш.
        Змінити це можна будь-коли в налаштуваннях.
      </p>
      <AuthSpread
        aside={
          <TitleSheet
            alias={typed['alias'] ?? ''}
            password={typed['password'] ?? ''}
            accepted={typed['accept'] === 'yes'}
          />
        }
      >
        {inviter.data ? (
          <div className="my-6">
            <Notice tone="success" title={`Тебе запрошує ${inviter.data.alias}`}>
              Підтверди пошту, зайди в три різні дні й опублікуй твір або залиш два змістовні
              коментарі, і отримаєш {sparks(inviter.data.bonus)}.
            </Notice>
          </div>
        ) : null}
        <GoogleLink href={googleSignInUrl('/reader', invite)}>
          Зареєструватися через Google
        </GoogleLink>

        <Form
          label="Реєстрація"
          onValues={setTyped}
          onSubmit={(event) => {
            const {
              alias = '',
              email = '',
              password = '',
              accept = '',
              visible = '',
            } = formValues(event);
            // The API refuses anything but true, and names the field when the box is left empty.
            const body = {
              alias,
              email,
              password,
              accept_terms: (accept === 'yes') as true,
              is_public: visible === 'yes',
              ...(invite ? { invite } : {}),
            };
            register.mutate(body, {
              onSuccess: () => {
                forgetInvite();
                void navigate('/reader');
              },
            });
          }}
        >
          <TextField
            label="Псевдонім"
            name="alias"
            autoComplete="nickname"
            maxLength={60}
            required
            hint="Так тебе бачитимуть читачі. Змінити можна потім."
            error={fieldError(register.error, 'alias')}
          />
          <TextField
            label="Електронна адреса"
            name="email"
            type="email"
            autoComplete="email"
            required
            error={fieldError(register.error, 'email')}
          />
          <TextField
            label="Пароль"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={10}
            required
            hint="Щонайменше 10 символів. Фраза з кількох слів запам’ятовується легше."
            error={fieldError(register.error, 'password')}
          />
          <div className="flex items-start gap-3">
            <input
              id={visible}
              name="visible"
              value="yes"
              type="checkbox"
              className="mt-1 size-5 shrink-0 accent-margin"
            />
            <label htmlFor={visible}>
              Відкрити мій профіль
              <span className="mt-1 block text-sm text-quiet">
                Інші одразу побачать тебе серед новеньких і зможуть подружитися.
              </span>
            </label>
          </div>
          <div>
            <div className="flex items-start gap-3">
              <input
                id={terms}
                name="accept"
                value="yes"
                type="checkbox"
                required
                aria-invalid={termsError ? true : undefined}
                aria-describedby={termsError ? `${terms}-error` : undefined}
                className="mt-1 size-5 shrink-0 accent-margin"
              />
              <label htmlFor={terms}>
                Я приймаю{' '}
                <Link to="/terms" target="_blank" className="underline underline-offset-4">
                  умови користування
                </Link>{' '}
                і{' '}
                <Link to="/privacy" target="_blank" className="underline underline-offset-4">
                  політику конфіденційності
                </Link>
                .
              </label>
            </div>
            {termsError ? (
              <p id={`${terms}-error`} className="mt-1.5 text-sm text-margin">
                Щоб зареєструватися, прийми умови.
              </p>
            ) : null}
          </div>
          <FormError error={register.error} />
          <div>
            <Button type="submit" busy={register.isPending}>
              Створити обліковий запис
            </Button>
          </div>
        </Form>

        <p className="auth-switch">
          Уже маєш обліковий запис?{' '}
          <Link to="/sign-in" className="font-medium underline underline-offset-4">
            Увійди
          </Link>
        </p>
      </AuthSpread>
    </SheetRow>
  );
}
