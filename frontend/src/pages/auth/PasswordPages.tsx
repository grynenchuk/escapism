import { useMutation } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';

import { fieldError, Form, FormError, formValues } from '@/features/auth/AuthForm';
import { api, unwrap } from '@/shared/api/client';
import { Button, ButtonLink } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';
import { TextField } from '@/shared/components/TextField';

import { AuthCard } from './AuthSheets';

/** Links in letters carry their secret after "#", so it never reaches a server log. */
export function useLinkToken(): string {
  return useLocation().hash.replace(/^#/, '');
}

export function ForgotPasswordPage() {
  const forgot = useMutation({
    mutationFn: (email: string) =>
      unwrap(api.POST('/api/v1/auth/password/forgot', { body: { email } })),
  });

  return (
    <SheetRow note="Пароль">
      <PageHeading title="Відновити пароль" />
      {forgot.isSuccess ? (
        <div className="mt-8">
          <Notice tone="success" title="Перевір пошту.">
            Якщо ця адреса зареєстрована, ми надіслали лист із посиланням. Воно діє одну годину.
          </Notice>
        </div>
      ) : (
        <>
          <p className="mt-4 max-w-prose text-quiet">
            Назви адресу, з якою реєструвався(-лася). Надішлемо посилання, щоб задати новий пароль.
          </p>
          <AuthCard>
            <Form
              label="Відновлення пароля"
              onSubmit={(event) => {
                forgot.mutate(formValues(event)['email'] ?? '');
              }}
            >
              <TextField
                label="Електронна адреса"
                name="email"
                type="email"
                autoComplete="email"
                required
                error={fieldError(forgot.error, 'email')}
              />
              <FormError error={forgot.error} />
              <div>
                <Button type="submit" busy={forgot.isPending}>
                  Надіслати посилання
                </Button>
              </div>
            </Form>
          </AuthCard>
        </>
      )}
      <p className="mt-10">
        <Link to="/sign-in" className="underline underline-offset-4">
          Повернутися до входу
        </Link>
      </p>
    </SheetRow>
  );
}

export function ResetPasswordPage() {
  const token = useLinkToken();
  const reset = useMutation({
    mutationFn: (password: string) =>
      unwrap(api.POST('/api/v1/auth/password/reset', { body: { token, password } })),
  });

  if (!token) {
    return (
      <SheetRow note="Пароль">
        <PageHeading title="Новий пароль" />
        <div className="mt-8">
          <Notice tone="warning" title="У посиланні бракує частини.">
            Відкрий посилання з листа повністю або{' '}
            <Link to="/forgot-password" className="underline">
              замов нове
            </Link>
            .
          </Notice>
        </div>
      </SheetRow>
    );
  }

  return (
    <SheetRow note="Пароль">
      <PageHeading title="Новий пароль" />
      {reset.isSuccess ? (
        <div className="mt-8 grid gap-6">
          <Notice tone="success" title="Пароль змінено.">
            З міркувань безпеки ми завершили всі сеанси. Увійди з новим паролем.
          </Notice>
          <div>
            <ButtonLink to="/sign-in">Увійти</ButtonLink>
          </div>
        </div>
      ) : (
        <AuthCard>
          <Form
            label="Новий пароль"
            onSubmit={(event) => {
              reset.mutate(formValues(event)['password'] ?? '');
            }}
          >
            <TextField
              label="Новий пароль"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
              hint="Щонайменше 10 символів."
              error={fieldError(reset.error, 'password')}
            />
            <FormError error={reset.error} />
            <div>
              <Button type="submit" busy={reset.isPending}>
                Зберегти пароль
              </Button>
            </div>
          </Form>
        </AuthCard>
      )}
    </SheetRow>
  );
}
