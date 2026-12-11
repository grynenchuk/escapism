import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';
import { TextField } from '@/shared/components/TextField';

const COLOURS = [
  'paper',
  'raised',
  'rule',
  'field',
  'ink-quiet',
  'ink',
  'margin',
  'success',
  'warning',
];

/** Every shared component in every state, for development only. */
export function DesignPage() {
  const [name, setName] = useState('');
  return (
    <div className="space-y-16">
      <SheetRow note="Лише для розробки">
        <PageHeading title="Поля і текст" tab="Дизайн" />
      </SheetRow>

      <SheetRow note="Підключення">
        <Connection />
      </SheetRow>

      <SheetRow note="Кольори">
        <ul className="grid grid-cols-3 gap-4 sm:grid-cols-5">
          {COLOURS.map((colour) => (
            <li key={colour} className="text-sm text-quiet">
              <span
                className="mb-1 block h-14 rounded-sm border border-rule"
                style={{ background: `var(--${colour})` }}
              />
              {colour}
            </li>
          ))}
        </ul>
      </SheetRow>

      <SheetRow note="Леся Українка, 1890">
        <h2 className="text-heading font-medium">Contra spem spero!</h2>
        <p className="mt-4 font-reading text-reading whitespace-pre-line">
          {`Гетьте, думи, ви хмари осінні!
            То ж тепер весна золота!
            Чи то так у жалю, в голосінні
            Проминуть молодії літа?`}
        </p>
      </SheetRow>

      <SheetRow note="Кнопки">
        <div className="flex flex-wrap gap-3">
          <Button>Опублікувати</Button>
          <Button look="secondary">Зберегти чернетку</Button>
          <Button look="quiet">Скасувати</Button>
          <Button busy>Зберігаємо</Button>
          <Button disabled>Недоступно</Button>
        </div>
      </SheetRow>

      <SheetRow note="Поля вводу">
        <div className="grid max-w-xl gap-6">
          <TextField
            label="Псевдонім"
            hint="Так тебе бачитимуть читачі."
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
          <TextField label="Назва твору" error="Заповни це поле." />
        </div>
      </SheetRow>

      <SheetRow note="Повідомлення">
        <div className="grid gap-3">
          <Notice title="Твір чекає на перегляд" />
          <Notice tone="success" title="Зміни збережено" />
          <Notice tone="warning" title="Чернетку змінили на іншому пристрої" />
          <Notice tone="error" title="Не вдалося зберегти">
            Текст залишився в цьому вікні. Спробуй ще раз.
          </Notice>
        </div>
      </SheetRow>
    </div>
  );
}

function Connection() {
  const { data, error, isPending } = useQuery({
    queryKey: ['health'],
    queryFn: () => unwrap(api.GET('/health/ready')),
  });
  if (isPending) return <p>Перевіряємо сервер…</p>;
  if (error) return <Notice tone="error" title={error.message} />;
  return data.redis === 'ok' ? (
    <Notice tone="success" title="Сервер, база даних і черга працюють" />
  ) : (
    <Notice tone="warning" title="Сервер працює, але черга завдань недоступна" />
  );
}
