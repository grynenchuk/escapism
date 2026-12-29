import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { fieldError, Form, FormError, formValues } from '@/features/auth/AuthForm';
import { type Me, ME } from '@/features/auth/session';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';
import { IMAGE_TYPES, shrinkImage } from '@/shared/lib/shrinkImage';

import { Section } from './Section';

/** What is typed in the profile form, before it is saved. */
export type Draft = Record<string, string> | null;

export function ProfileSection({ me, onDraft }: { me: Me; onDraft: (draft: Draft) => void }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (body: {
      alias: string;
      slug: string;
      is_public: boolean;
      bio: string;
      social_url: string;
      editorial_ok: boolean;
      hide_online?: boolean;
    }) => unwrap(api.PATCH('/api/v1/me', { body })),
    onSuccess: (updated) => {
      client.setQueryData(ME, updated);
      // The server may tidy what was typed; the cover shows what was saved.
      onDraft(null);
    },
  });
  return (
    <Section title="Профіль">
      <PhotoField me={me} />
      <Form
        label="Профіль"
        onValues={onDraft}
        onSubmit={(event) => {
          const values = formValues(event);
          save.mutate({
            alias: values['alias'] ?? '',
            slug: values['slug'] ?? '',
            is_public: values['is_public'] === 'yes',
            editorial_ok: values['editorial_ok'] === 'yes',
            ...(me.premium_until ? { hide_online: values['hide_online'] === 'yes' } : {}),
            bio: values['bio'] ?? '',
            social_url: values['social_url'] ?? '',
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
        <TextField
          label="Соцмережа"
          name="social_url"
          inputMode="url"
          defaultValue={me.social_url}
          maxLength={500}
          placeholder="https://t.me/імʼя"
          hint="Telegram, Instagram або інша. Посилання побачать на твоїй сторінці."
          error={fieldError(save.error, 'social_url')}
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
        <label className="flex items-start gap-3">
          <input
            name="editorial_ok"
            value="yes"
            type="checkbox"
            defaultChecked={me.editorial_ok}
            className="account-switch"
          />
          <span>
            Дозволити редакції редагувати мої твори
            <span className="mt-1 block text-sm text-quiet">
              Редактори дізнаються про твої нові твори, зможуть лишати під ними помітки, які бачать
              читачі, і пропонувати свій варіант тексту. Сам текст зміниться, лише коли ти його
              приймеш.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input
            name="hide_online"
            value="yes"
            type="checkbox"
            defaultChecked={me.hide_online}
            disabled={!me.premium_until}
            className="account-switch"
          />
          <span>
            Не враховувати мене в «Зараз на сайті»
            <span className="mt-1 block text-sm text-quiet">
              {me.premium_until
                ? 'Лічильник не рахуватиме тебе, поки діє Premium.'
                : 'Доступно з Premium.'}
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

function PhotoField({ me }: { me: Me }) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const saved = (updated: Me) => {
    client.setQueryData(ME, updated);
  };
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const picture = await shrinkImage(file);
      return unwrap(
        api.PUT('/api/v1/me/photo', {
          body: picture as unknown as string,
          bodySerializer: (body: unknown) => body as BodyInit,
          headers: { 'Content-Type': picture.type },
        }),
      );
    },
    onSuccess: saved,
  });
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/v1/me/photo')),
    onSuccess: saved,
  });
  const busy = upload.isPending || remove.isPending;
  const error = upload.error ?? remove.error;
  const has = Boolean(me.appearance['photo']);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Avatar name={me.alias} size="lg" appearance={me.appearance} />
      <input
        ref={input}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        aria-label="Фото профілю"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) upload.mutate(file);
        }}
      />
      <Button type="button" disabled={busy} onClick={() => input.current?.click()}>
        {has ? 'Змінити фото' : 'Додати фото'}
      </Button>
      {has ? (
        <Button
          type="button"
          disabled={busy}
          onClick={() => {
            remove.mutate();
          }}
        >
          Прибрати
        </Button>
      ) : null}
      {error ? <p role="alert">{error.message}</p> : null}
    </div>
  );
}
