import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';

import { Form, FormError, formValues } from '@/features/auth/AuthForm';
import { type Me, useSessionChange, useSignOut } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { TextField } from '@/shared/components/TextField';

import { Section } from './Section';

export function LeaveSection({ me }: { me: Me }) {
  const forget = useSessionChange();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const leave = () => {
    forget(null);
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
    <Section title="Вийти або піти" danger>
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
        неможливо.{' '}
        <Link to="/delete-account" className="underline underline-offset-4">
          Що саме буде видалено
        </Link>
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
