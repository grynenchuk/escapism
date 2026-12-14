import { Link, useNavigate, useSearchParams } from 'react-router';

import { fieldError, Form, FormError, formValues } from '@/features/auth/AuthForm';
import { GOOGLE_ERRORS, googleSignInUrl, useSignIn } from '@/features/auth/session';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';
import { TextField } from '@/shared/components/TextField';
import { safePath } from '@/shared/lib/safePath';
import { homeFor } from '@/features/workspaces/home';

import { AuthSpread, GoogleLink, ReturnSheet } from './AuthSheets';

export function SignInPage() {
  const [params] = useSearchParams();
  const requestedNext = params.get('next');
  const next = safePath(requestedNext, '/reader');
  const googleError = GOOGLE_ERRORS[params.get('error') ?? ''];
  const signIn = useSignIn();
  const navigate = useNavigate();

  return (
    <SheetRow className="auth-row" note="Твої закладки, підписки й чернетки чекають на тебе.">
      <PageHeading title="Увійти" />
      <p className="mt-4 max-w-prose text-quiet">
        Твої закладки, підписки й чернетки чекають на тебе.
      </p>
      <AuthSpread aside={<ReturnSheet />}>
        {googleError ? (
          <div className="mt-6">
            <Notice tone="error" title={googleError} />
          </div>
        ) : null}

        <GoogleLink href={googleSignInUrl(next)}>Увійти через Google</GoogleLink>

        <Form
          label="Вхід паролем"
          onSubmit={(event) => {
            const { email = '', password = '' } = formValues(event);
            signIn.mutate(
              { email, password },
              {
                onSuccess: () => {
                  void navigate(requestedNext ? next : homeFor());
                },
              },
            );
          }}
        >
          <TextField
            label="Електронна адреса"
            name="email"
            type="email"
            autoComplete="email"
            required
            error={fieldError(signIn.error, 'email')}
          />
          <TextField
            label="Пароль"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            error={fieldError(signIn.error, 'password')}
          />
          <FormError error={signIn.error} />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button type="submit" busy={signIn.isPending}>
              Увійти
            </Button>
            <Link to="/forgot-password" className="underline underline-offset-4">
              Забув(-ла) пароль?
            </Link>
          </div>
        </Form>

        <p className="auth-switch">
          Ще немає облікового запису?{' '}
          <Link to="/register" className="font-medium underline underline-offset-4">
            Зареєструйся
          </Link>
        </p>
      </AuthSpread>
    </SheetRow>
  );
}
