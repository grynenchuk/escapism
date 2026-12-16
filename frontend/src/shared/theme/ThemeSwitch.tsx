import { Monitor, Moon, Sun } from 'lucide-react';
import { useState } from 'react';

import { applyTheme, readTheme, type Theme } from './theme';

const OPTIONS: { value: Theme; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Світла тема', Icon: Sun },
  { value: 'dark', label: 'Темна тема', Icon: Moon },
  { value: 'system', label: 'Як у системі', Icon: Monitor },
];

export function ThemeSwitch({ onChoose }: { onChoose?: (() => void) | undefined }) {
  const [theme, setTheme] = useState(readTheme);
  return (
    <fieldset className="flex">
      <legend className="sr-only">Тема</legend>
      {OPTIONS.map(({ value, label, Icon }) => (
        <label
          key={value}
          title={label}
          className="grid size-11 cursor-pointer place-items-center rounded-sm text-quiet hover:text-ink has-checked:bg-raised has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-margin max-[26rem]:size-10"
        >
          <input
            type="radio"
            name="theme"
            className="sr-only"
            checked={theme === value}
            onChange={() => {
              applyTheme(value);
              setTheme(value);
              onChoose?.();
            }}
          />
          <Icon aria-hidden="true" className="size-5" />
          <span className="sr-only">{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
