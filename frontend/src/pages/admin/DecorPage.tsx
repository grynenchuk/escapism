import { useQueryClient } from '@tanstack/react-query';
import { Lightbulb, type LucideIcon, Snowflake } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { Chips, Data, Panel } from '@/features/admin/ui';
import { type Decor, DECOR } from '@/features/decor/api';
import { Garland } from '@/features/decor/Garland';
import { Snow } from '@/features/decor/Snow';
import { Thread } from '@/features/decor/Thread';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { usePrefersReducedMotion } from '@/shared/motion';

const AMOUNTS = [
  ['light', 'Ледь-ледь'],
  ['medium', 'Помірно'],
  ['thick', 'Густо'],
] as const;
const TONES = [
  ['warm', 'Тепле світло'],
  ['festive', 'Різнобарвна'],
] as const;

export function DecorPage() {
  // Nothing is hidden from the public answer, so the administration has no reading of its own.
  const decor = useAdminData(DECOR, () => unwrap(api.GET('/api/v1/decor')));
  return (
    <Panel
      title="Сезонні прикраси"
      hint="Зміни видно на зразку одразу, а на сайті після збереження."
    >
      <Data query={decor}>{(data) => <Editor initial={data} />}</Data>
    </Panel>
  );
}

function Editor({ initial }: { initial: Decor }) {
  const client = useQueryClient();
  const [decor, setDecor] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const save = useAdminChange(async () => {
    const kept = await unwrap(api.PUT('/api/v1/admin/decor', { body: decor }));
    setSaved(kept);
    // The page around this form is dressed at once.
    client.setQueryData(DECOR, kept);
  });
  const change = (next: Partial<Decor>) => {
    save.reset();
    setDecor({ ...decor, ...next });
  };
  const { snow, garland } = decor;
  const changed = JSON.stringify(decor) !== JSON.stringify(saved);
  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <Preview decor={decor} />
      <ul>
        <Effect
          icon={Snowflake}
          title="Легкий сніг"
          text="Повільно падає над сторінками. Там, де читають, пишуть і листуються, його немає."
          on={snow.on}
          onToggle={(on) => {
            change({ snow: { ...snow, on } });
          }}
        >
          <Chips
            label="Скільки снігу"
            value={snow.amount}
            options={AMOUNTS}
            onChange={(value) => {
              change({ snow: { ...snow, amount: value as Decor['snow']['amount'] } });
            }}
          />
        </Effect>
        <Effect
          icon={Lightbulb}
          title="Гірлянда на назві"
          text="Тонкий дротик із вогниками обвиває напис Escapism і тягнеться вздовж усієї шапки."
          on={garland.on}
          onToggle={(on) => {
            change({ garland: { ...garland, on } });
          }}
        >
          <Chips
            label="Колір гірлянди"
            value={garland.tone}
            options={TONES}
            onChange={(value) => {
              change({ garland: { ...garland, tone: value as Decor['garland']['tone'] } });
            }}
          />
        </Effect>
      </ul>
      {save.error ? <Notice tone="error" title={save.error.message} /> : null}
      {save.isSuccess ? <Notice tone="success" title="Оформлення збережено" /> : null}
      <Button
        type="submit"
        busy={save.isPending}
        disabled={!changed}
        className="justify-self-start"
      >
        Зберегти
      </Button>
    </form>
  );
}

/** One effect: its switch, and its settings while it is on. */
function Effect({
  icon: Icon,
  title,
  text,
  on,
  onToggle,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <li className="adm-effect">
      <label>
        <Icon aria-hidden="true" size={20} />
        <span>
          <strong>{title}</strong>
          <small>{text}</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label={title}
          checked={on}
          onChange={(event) => {
            onToggle(event.target.checked);
          }}
        />
      </label>
      {on ? children : null}
    </li>
  );
}

/** A small page in what is chosen above, before anyone else sees it. */
function Preview({ decor }: { decor: Decor }) {
  const still = usePrefersReducedMotion();
  return (
    <div className="grid gap-2">
      <div className="adm-decor" aria-hidden="true">
        <div className="adm-decor-top" data-garland-scope="">
          <span>
            Escapism
            {decor.garland.on ? <Garland /> : null}
          </span>
          <span className="feed-avatar feed-avatar-md">А</span>
          {decor.garland.on ? <Thread tone={decor.garland.tone} /> : null}
        </div>
        <p>Одного зимового вечора…</p>
        {decor.snow.on && !still ? <Snow inside amount={decor.snow.amount} /> : null}
      </div>
      {decor.snow.on && still ? (
        <p className="adm-hint">
          На твоєму пристрої вимкнено анімації, тому снігу тут не видно. Інші його побачать.
        </p>
      ) : null}
    </div>
  );
}
