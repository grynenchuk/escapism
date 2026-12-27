import { type SyntheticEvent, useState } from 'react';

import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { TextArea } from '@/shared/components/Field';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { type Theme, useAddTheme, useRemoveTheme, useThemes } from './api';
import { ThemeCard } from './DuelParts';

const DAY = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' });

function Cards({ title, themes }: { title: string; themes: Theme[] }) {
  if (!themes.length) return null;
  return (
    <section className="grid min-w-0 gap-4">
      <h2 className="duel-heading">{title}</h2>
      <ul className="duel-grid">
        {themes.map((theme) => (
          <li key={theme.id}>
            <ThemeCard theme={theme} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The themes anyone may join this week, and how the last ones ended. */
export function Themes() {
  const { data, isPending, isError, refetch } = useThemes();
  if (isPending) return <Skeleton count={3} />;
  if (isError)
    return <ErrorState compact title="Теми не завантажились" onRetry={() => void refetch()} />;
  return (
    <div className="grid min-w-0 gap-8">
      <p className="duel-deadline">
        Щопонеділка нові теми. До четверга пишемо наосліп, з п’ятниці до неділі голосуємо. Найкращий
        текст дає автору бал у рейтингу.
      </p>
      <Cards title="Цього тижня" themes={data.current} />
      <Cards title="Попередні теми" themes={data.previous} />
      {data.can_manage ? <Manage upcoming={data.upcoming} /> : null}
    </div>
  );
}

/** For administrators: themes of their own, for this week or a later one. */
function Manage({ upcoming }: { upcoming: Theme[] }) {
  const add = useAddTheme();
  const remove = useRemoveTheme();
  const [week, setWeek] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    add.mutate(
      { week, title, description },
      {
        onSuccess: () => {
          setTitle('');
          setDescription('');
        },
      },
    );
  };
  const error = add.error ?? remove.error;
  return (
    <section className="duel-writing grid min-w-0 gap-5">
      <h2 className="duel-heading">Свої теми</h2>
      {upcoming.length ? (
        <ul aria-label="Майбутні теми" className="duel-roll">
          {upcoming.map((theme) => (
            <li key={theme.id}>
              <span>
                {DAY.format(new Date(`${theme.week}T12:00:00`))}: «{theme.title}»
              </span>
              <Button
                look="quiet"
                disabled={remove.isPending}
                aria-label={`Прибрати тему «${theme.title}»`}
                onClick={() => {
                  remove.mutate(theme.id);
                }}
              >
                Прибрати
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <form aria-label="Нова тема тижня" className="grid min-w-0 gap-4" onSubmit={submit}>
        <TextField
          label="Тиждень"
          type="date"
          required
          hint="Будь-який день потрібного тижня. Решту до трьох тем додамо самі."
          value={week}
          onChange={(event) => {
            setWeek(event.target.value);
          }}
        />
        <TextField
          label="Тема"
          required
          minLength={3}
          maxLength={180}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <TextArea
          label="Підказка"
          rows={2}
          maxLength={500}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
          }}
        />
        {error ? <Notice tone="error" title={error.message} /> : null}
        {add.isSuccess ? <Notice tone="success" title="Тему додано" /> : null}
        <Button type="submit" className="justify-self-start" busy={add.isPending}>
          Додати тему
        </Button>
      </form>
    </section>
  );
}
