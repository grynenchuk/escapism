import { type SyntheticEvent, useState } from 'react';

import { Button } from '@/shared/components/Button';
import { TextArea } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { type NewCharacter, useCreateCharacter } from './api';
import { DossierFields, EMPTY_DOSSIER } from './dossier';

type Draft = Omit<NewCharacter, 'gender'> & { gender: NewCharacter['gender'] | '' };

const EMPTY: Draft = {
  ...EMPTY_DOSSIER,
  name: '',
  nickname: '',
  job: '',
  story: '',
  gender: '',
  direction: 'poetry',
};

function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: T | '';
  options: { id: T; label: string; text?: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium">{legend}</legend>
      <div className="sim-choices">
        {options.map((option) => (
          <label key={option.id} className="sim-choice">
            <input
              type="radio"
              name={name}
              required
              checked={value === option.id}
              onChange={() => {
                onChange(option.id);
              }}
            />
            <span>
              <strong>{option.label}</strong>
              {option.text ? <small>{option.text}</small> : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CreateCharacter() {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const create = useCreateCharacter();
  const set = (changes: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...changes }));
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const { gender } = draft;
    if (gender) create.mutate({ ...draft, gender });
  };

  return (
    <form className="sim-panel sim-form" onSubmit={submit}>
      <div>
        <h2>Створи персонажа симулятора</h2>
        <p className="sim-quiet">
          Це ігровий персонаж. Твоя анкета автора в літературному просторі існує окремо.
        </p>
      </div>
      <div className="sim-fields">
        <TextField
          label="Як тебе звати?"
          required
          maxLength={70}
          value={draft.name}
          onChange={(event) => {
            set({ name: event.target.value });
          }}
        />
        <TextField
          label="Твій псевдонім"
          required
          maxLength={40}
          hint="Ім’я, під яким тебе читатимуть"
          value={draft.nickname}
          onChange={(event) => {
            set({ nickname: event.target.value });
          }}
        />
        <TextField
          label="Ким ти працюєш?"
          maxLength={80}
          placeholder="Наприклад, бариста або редактор"
          value={draft.job}
          onChange={(event) => {
            set({ job: event.target.value });
          }}
        />
      </div>
      <TextArea
        label="Твоя історія"
        maxLength={500}
        placeholder="Чому ти пишеш? Про що мрієш?"
        value={draft.story}
        onChange={(event) => {
          set({ story: event.target.value });
        }}
      />
      <Choice
        legend="Стать персонажа"
        name="gender"
        value={draft.gender}
        options={[
          { id: 'female', label: 'Жіноча' },
          { id: 'male', label: 'Чоловіча' },
        ]}
        onChange={(gender) => {
          set({ gender });
        }}
      />
      <Choice
        legend="Твій напрям"
        name="direction"
        value={draft.direction}
        options={[
          { id: 'poetry', label: 'Поезія', text: 'Слова, образи та ритм' },
          { id: 'prose', label: 'Проза', text: 'Історії, персонажі та світи' },
        ]}
        onChange={(direction) => {
          set({ direction });
        }}
      />
      <DossierFields
        value={draft}
        onChange={(dossier) => {
          set(dossier);
        }}
      />
      {create.isError ? <Notice tone="error" title={create.error.message} /> : null}
      <Button type="submit" busy={create.isPending}>
        Почати свою історію
      </Button>
    </form>
  );
}
