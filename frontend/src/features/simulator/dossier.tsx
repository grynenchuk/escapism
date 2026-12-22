import { SelectField } from '@/shared/components/Field';

import type { Dossier } from './api';
import { Avatar, AVATAR_COUNT } from './Avatar';

// The API accepts exactly these; the types below fail the build if the two lists drift apart.
export const CITIES = [
  'Львів',
  'Вінниця',
  'Київ',
  'Одеса',
  'Харків',
  'Дніпро',
  'Луцьк',
  'Чернівці',
  'Тернопіль',
  'Івано-Франківськ',
] satisfies Dossier['city'][];

export const STYLES = [
  'Лірична поезія',
  'Філософська поезія',
  'Урбаністична поезія',
  'Верлібр',
  'Громадянська поезія',
  'Іронічна поезія',
  'Експериментальна проза',
  'Сучасна проза',
] satisfies Dossier['style'][];

export const GOALS: Record<Exclude<Dossier['goal'], ''>, string> = {
  collection: 'Перша успішна збірка',
  voice: 'Стати голосом покоління',
  wealth: 'Стати заможним автором',
  stage: 'Підкорити сцену',
  reputation: 'Знайти своїх читачів',
};

export const EMPTY_DOSSIER: Dossier = { city: '', style: '', goal: '', avatar_index: 0 };

/** The parts of the character that may be changed at any time. */
export function DossierFields({
  value,
  onChange,
}: {
  value: Dossier;
  onChange: (value: Dossier) => void;
}) {
  return (
    <>
      <fieldset>
        <legend className="mb-1.5 font-medium">Аватар</legend>
        <div className="sim-avatars">
          {Array.from({ length: AVATAR_COUNT }, (_, index) => (
            <label key={index} className="sim-avatar-choice">
              <input
                type="radio"
                name="avatar"
                className="sr-only"
                checked={value.avatar_index === index}
                onChange={() => {
                  onChange({ ...value, avatar_index: index });
                }}
              />
              <Avatar index={index} />
            </label>
          ))}
        </div>
      </fieldset>
      <div className="sim-fields">
        <SelectField
          label="Місто персонажа"
          value={value.city}
          onChange={(event) => {
            onChange({ ...value, city: event.target.value as Dossier['city'] });
          }}
        >
          <option value="">Обери місто</option>
          {CITIES.map((city) => (
            <option key={city}>{city}</option>
          ))}
        </SelectField>
        <SelectField
          label="Творчий стиль"
          value={value.style}
          onChange={(event) => {
            onChange({ ...value, style: event.target.value as Dossier['style'] });
          }}
        >
          <option value="">Обери стиль</option>
          {STYLES.map((style) => (
            <option key={style}>{style}</option>
          ))}
        </SelectField>
        <SelectField
          label="Творча мета"
          value={value.goal}
          onChange={(event) => {
            onChange({ ...value, goal: event.target.value as Dossier['goal'] });
          }}
        >
          <option value="">Обери мету</option>
          {Object.entries(GOALS).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </SelectField>
      </div>
    </>
  );
}
