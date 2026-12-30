import { Camera } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { fieldError, FormError, formValues } from '@/features/auth/AuthForm';
import { useSavePhoto, useSaveProfile } from '@/features/auth/profile';
import type { Me } from '@/features/auth/session';
import { TextField } from '@/shared/components/TextField';
import { IMAGE_TYPES } from '@/shared/lib/shrinkImage';

/*
 * One's own page changed where it stands: the words turn into fields in their places, and the portrait
 * takes a new photo. The rest of the settings live on the account page.
 */

/** The parts of the form stand in different corners of the page's head and belong together by this name. */
const FORM = 'profile-edit';

/** The portrait on one's own page, with a camera that changes the photo at any time. */
export function OwnPortrait({
  me,
  editing,
  onStories,
  portrait,
}: {
  me: Me;
  editing: boolean;
  /** Opens one's stories; absent when there are none. */
  onStories: (() => void) | undefined;
  /** Draws the portrait; while a new photo is on its way, with that photo in it. */
  portrait: (preview: string | null) => ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const photo = useSavePhoto();
  const [preview, setPreview] = useState<string | null>(null);
  const choose = () => input.current?.click();
  const take = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      // A data address: the site's security policy does not let pages show `blob:` ones.
      setPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
    photo.mutate(file, {
      onSettled: () => {
        reader.abort();
        setPreview(null);
      },
    });
  };
  const label = me.appearance['photo'] ? 'Змінити фото' : 'Додати фото';
  // While the page is being changed, the whole portrait is about its photo, not about the story.
  const watch = editing ? undefined : onStories;
  return (
    <div className="ap-portrait">
      <button
        type="button"
        className={`ap-ring is-own ${watch ? 'has-story' : ''}`}
        aria-label={watch ? 'Твої історії' : label}
        disabled={!watch && photo.isPending}
        onClick={watch ?? choose}
      >
        {portrait(preview)}
      </button>
      <button
        type="button"
        className="ap-camera"
        aria-label={watch ? label : undefined}
        aria-hidden={watch ? undefined : true}
        tabIndex={watch ? undefined : -1}
        title={label}
        disabled={photo.isPending}
        onClick={choose}
      >
        <Camera aria-hidden="true" size={18} />
      </button>
      <input
        ref={input}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        aria-label="Фото профілю"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) take(file);
        }}
      />
      {editing && me.appearance['photo'] ? (
        <button
          type="button"
          className="ap-photo-drop"
          disabled={photo.isPending}
          onClick={() => {
            photo.mutate(null);
          }}
        >
          Прибрати фото
        </button>
      ) : null}
      {photo.isError ? (
        <p className="ap-photo-error" role="alert">
          {photo.error.message}
        </p>
      ) : null}
    </div>
  );
}

/** The state of the form, for its parts to share. */
export function useProfileEdit(onDone: () => void) {
  const save = useSaveProfile();
  const navigate = useNavigate();
  return {
    save,
    form: (
      <form
        id={FORM}
        aria-label="Редагування профілю"
        noValidate
        onSubmit={(event) => {
          const { alias = '', slug = '', bio = '', social_url = '' } = formValues(event);
          save.mutate(
            { alias, slug, bio, social_url },
            {
              onSuccess: (updated) => {
                onDone();
                // A new address of the page: the old one leads nowhere any more.
                void navigate(`/authors/${updated.slug}`, {
                  replace: true,
                  preventScrollReset: true,
                });
              },
            },
          );
        }}
      />
    ),
  };
}

type Save = ReturnType<typeof useProfileEdit>['save'];

export function NameFields({ me, save }: { me: Me; save: Save }) {
  return (
    <div className="ap-fields">
      <TextField
        form={FORM}
        label="Псевдонім"
        name="alias"
        defaultValue={me.alias}
        maxLength={60}
        required
        // Opened by «Редагувати»: the first field is where the person is heading.
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        error={fieldError(save.error, 'alias')}
      />
      <TextField
        form={FORM}
        label="Адреса сторінки"
        name="slug"
        defaultValue={me.slug}
        maxLength={40}
        autoCapitalize="none"
        hint="Латинські літери, цифри, дефіси. Старе посилання перестане працювати."
        error={fieldError(save.error, 'slug')}
      />
    </div>
  );
}

export function AboutFields({ me, save }: { me: Me; save: Save }) {
  const [length, setLength] = useState(me.bio.length);
  return (
    <div className="ap-fields">
      <label className="ap-field-bio">
        <span className="mb-1.5 block font-medium">Про себе</span>
        <textarea
          form={FORM}
          name="bio"
          defaultValue={me.bio}
          maxLength={600}
          rows={4}
          placeholder="Кілька рядків: що пишеш, що читаєш, що тебе цікавить у літературі."
          onChange={(event) => {
            setLength(event.target.value.length);
          }}
        />
        <small aria-hidden="true">{length} / 600</small>
      </label>
      <TextField
        form={FORM}
        label="Соцмережа"
        name="social_url"
        inputMode="url"
        defaultValue={me.social_url}
        maxLength={500}
        placeholder="https://t.me/імʼя"
        error={fieldError(save.error, 'social_url')}
      />
      <FormError error={save.error} />
      <Link to="/account" className="ap-more-settings">
        Приватність, пошта й інші налаштування
      </Link>
    </div>
  );
}

export function EditActions({ save, onCancel }: { save: Save; onCancel: () => void }) {
  return (
    <div className="ap-actions">
      <button type="submit" form={FORM} className="sp-button" disabled={save.isPending}>
        {save.isPending ? 'Зберігаємо…' : 'Зберегти'}
      </button>
      <button type="button" className="sp-button is-quiet" onClick={onCancel}>
        Скасувати
      </button>
    </div>
  );
}
