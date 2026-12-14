import { useMutation, useQueryClient } from '@tanstack/react-query';

import { fieldError, Form, FormError, formValues } from '@/features/auth/AuthForm';
import { SESSIONS } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { Section } from './Section';

export function PasswordSection() {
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
