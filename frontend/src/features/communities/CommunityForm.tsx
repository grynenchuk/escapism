import { type SyntheticEvent, useState } from 'react';

import { ApiError } from '@/shared/api/errors';
import { Button } from '@/shared/components/Button';
import { FormFoot, FormSection, SelectField, TextArea } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import type { CommunityInput } from './api';
import type { Privacy } from './types';

export function CommunityForm({
  initial,
  submitLabel,
  lockPrivacy = false,
  busy,
  error,
  onSubmit,
}: {
  initial?: CommunityInput;
  submitLabel: string;
  /** Only the owner changes who may join. */
  lockPrivacy?: boolean;
  busy: boolean;
  error: Error | null;
  onSubmit: (value: CommunityInput) => void;
}) {
  const [value, setValue] = useState<CommunityInput>(
    initial ?? {
      name: '',
      summary: '',
      description: '',
      category: '',
      privacy: 'public',
      tags: [],
      rules: '',
      language: 'uk',
    },
  );
  const [tags, setTags] = useState(value.tags.join(', '));
  const fields = error instanceof ApiError ? error.fields : {};
  const set = (patch: Partial<CommunityInput>) => {
    setValue((current) => ({ ...current, ...patch }));
  };
  return (
    <form
      className="grid min-w-0 gap-8"
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        const list = tags.split(',').map((tag) => tag.trim());
        onSubmit({ ...value, tags: [...new Set(list)].filter(Boolean) });
      }}
    >
      <FormSection title="Про спільноту" text="Це бачать у списку спільнот і вгорі її сторінки.">
        <TextField
          label="Назва"
          required
          maxLength={120}
          value={value.name}
          error={fields['name']}
          onChange={(event) => {
            set({ name: event.target.value });
          }}
        />
        <TextField
          label="Коротко про спільноту"
          hint="До 240 знаків: це видно на картці."
          required
          maxLength={240}
          value={value.summary}
          error={fields['summary']}
          onChange={(event) => {
            set({ summary: event.target.value });
          }}
        />
        <TextArea
          label="Опис"
          maxLength={5000}
          value={value.description}
          error={fields['description']}
          onChange={(event) => {
            set({ description: event.target.value });
          }}
        />
      </FormSection>
      <FormSection title="Як її знайти" text="За напрямом і мітками спільноту шукають інші.">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Напрям"
            hint="Наприклад: поезія, фентезі, читацький клуб."
            maxLength={60}
            value={value.category}
            error={fields['category']}
            onChange={(event) => {
              set({ category: event.target.value });
            }}
          />
          <SelectField
            label="Мова спільноти"
            value={value.language}
            error={fields['language']}
            onChange={(event) => {
              set({ language: event.target.value });
            }}
          >
            <option value="uk">Українська</option>
            <option value="en">Англійська</option>
            <option value="pl">Польська</option>
          </SelectField>
        </div>
        <TextField
          label="Мітки"
          hint="Через кому, не більше десяти."
          value={tags}
          error={fields['tags']}
          onChange={(event) => {
            setTags(event.target.value);
          }}
        />
      </FormSection>
      <FormSection title="Участь і правила">
        <SelectField
          label="Хто може приєднатися"
          disabled={lockPrivacy}
          value={value.privacy}
          error={fields['privacy']}
          onChange={(event) => {
            set({ privacy: event.target.value as Privacy });
          }}
        >
          <option value="public">Будь-хто, одразу</option>
          <option value="private">Лише за запитом, який ти приймаєш</option>
          <option value="hidden">Лише запрошені; спільноти не видно в каталозі</option>
        </SelectField>
        <TextArea
          label="Правила"
          maxLength={5000}
          value={value.rules}
          error={fields['rules']}
          onChange={(event) => {
            set({ rules: event.target.value });
          }}
        />
      </FormSection>
      <FormFoot>
        {error ? <Notice tone="error" title={error.message} /> : null}
        <Button type="submit" busy={busy} className="justify-self-start">
          {submitLabel}
        </Button>
      </FormFoot>
    </form>
  );
}
