import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { fieldError, Form, FormError, formValues } from '@/features/auth/AuthForm';
import { googleSignInUrl, useRegister } from '@/features/auth/session';
import { Button } from '@/shared/components/Button';
import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';
import { TextField } from '@/shared/components/TextField';

import { AuthSpread, GoogleLink, TitleSheet } from './AuthSheets';

// The terms and privacy policy still live on the current site.
const TERMS = 'https://escapism.top/terms.html';
const PRIVACY = 'https://escapism.top/privacy.html';

export function RegisterPage() {
  const register = useRegister();
  const navigate = useNavigate();
  const terms = useId();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const termsError = fieldError(register.error, 'accept_terms');

  return (
    <SheetRow className="auth-row" note="Новий аркуш">
      <PageHeading title="Реєстрація" />
      <p className="mt-4 max-w-prose text-quiet">
        Профіль спершу закритий. Відкрити його й почати публікуватися можна будь-коли в
        налаштуваннях.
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
        <GoogleLink href={googleSignInUrl('/reader')}>Зареєструватися через Google</GoogleLink>

        <Form
          label="Реєстрація"
          onValues={setTyped}
          onSubmit={(event) => {
            const { alias = '', email = '', password = '', accept = '' } = formValues(event);
            // The API refuses anything but true, and names the field when the box is left empty.
            const body = { alias, email, password, accept_terms: (accept === 'yes') as true };
            register.mutate(body, {
              onSuccess: () => {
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
                <a href={TERMS} className="underline underline-offset-4">
                  умови користування
                </a>{' '}
                і{' '}
                <a href={PRIVACY} className="underline underline-offset-4">
                  політику конфіденційності
                </a>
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
