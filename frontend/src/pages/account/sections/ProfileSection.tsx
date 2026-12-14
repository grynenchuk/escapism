import { useMutation, useQueryClient } from '@tanstack/react-query';

import { fieldError, Form, FormError, formValues } from '@/features/auth/AuthForm';
import { type Me, ME } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { Section } from './Section';

/** What is typed in the profile form, before it is saved. */
export type Draft = Record<string, string> | null;

export function ProfileSection({ me, onDraft }: { me: Me; onDraft: (draft: Draft) => void }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (body: { alias: string; slug: string; is_public: boolean; bio: string }) =>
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
            bio: values['bio'] ?? '',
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
        <label className="account-bio">
          <span>Про себе</span>
          <textarea
            name="bio"
            defaultValue={me.bio}
            maxLength={600}
            rows={4}
            placeholder="Кілька рядків: що пишеш, що читаєш, що тебе цікавить у літературі."
          />
          <small>Показується на твоїй сторінці автора. До 600 символів.</small>
        </label>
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
