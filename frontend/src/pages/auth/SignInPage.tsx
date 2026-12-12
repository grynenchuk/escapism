import { Link, useNavigate, useSearchParams } from 'react-router';

import { fieldError, Form, FormError, formValues } from '@/features/auth/AuthForm';
import { GOOGLE_ERRORS, googleSignInUrl, useSignIn } from '@/features/auth/session';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';
import { TextField } from '@/shared/components/TextField';

export function SignInPage() {
  const [params] = useSearchParams();
  const next = params.get('next') ?? '/account';
  const googleError = GOOGLE_ERRORS[params.get('error') ?? ''];
  const signIn = useSignIn();
  const navigate = useNavigate();

  return (
    <SheetRow note="Вхід">
      <PageHeading title="Увійти" />
      <p className="mt-4 max-w-prose text-quiet">
        Твої закладки, підписки й чернетки чекають на тебе.
      </p>
      {googleError ? (
        <div className="mt-6">
          <Notice tone="error" title={googleError} />
        </div>
      ) : null}

      <a
        href={googleSignInUrl(next)}
        className="mt-8 inline-flex min-h-11 items-center justify-center gap-2 rounded-sm border border-field px-5 py-2 font-medium hover:border-ink hover:bg-raised"
      >
        Увійти через Google
      </a>

      <Form
        label="Вхід паролем"
        onSubmit={(event) => {
          const { email = '', password = '' } = formValues(event);
          signIn.mutate(
            { email, password },
            {
              onSuccess: () => {
                void navigate(next.startsWith('/') && !next.startsWith('//') ? next : '/account');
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

      <p className="mt-10">
        Ще немає облікового запису?{' '}
        <Link to="/register" className="font-medium underline underline-offset-4">
          Зареєструйся
        </Link>
      </p>
    </SheetRow>
  );
}
