import '@/shared/components/manuscript.css';

import { useId, useState } from 'react';
import { useNavigate } from 'react-router';

import { Button } from '@/shared/components/Button';
import { FormFoot, FormSection, TextArea } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { useChallenge, useOpenCall, useThemes } from './api';
import { PersonField, slugOf, TeamFields } from './PersonField';

const STAKES = [
  { value: 0, label: 'Без ставки', note: 'заради слави' },
  { value: 10, label: '10 ✦', note: 'жменька' },
  { value: 50, label: '50 ✦', note: 'відчутно' },
  { value: 100, label: '100 ✦', note: 'по-дорослому' },
] as const;

const DAYS = [
  { value: 1, label: '1 день', note: 'на одному подиху' },
  { value: 3, label: '3 дні', note: 'щоб відлежалось' },
  { value: 7, label: '7 днів', note: 'тиждень чернеток' },
  { value: 14, label: '14 днів', note: 'без поспіху' },
];

const SIZES = [
  { value: 1, label: '1 на 1', note: 'віч-на-віч' },
  { value: 2, label: '2 на 2', note: 'з товаришем' },
  { value: 3, label: '3 на 3', note: 'трійка на трійку' },
];

const RIVALS = [
  { anyone: true, label: 'Будь-кого', note: 'хто перший прийме' },
  { anyone: false, label: 'Когось певного', note: 'людину або команду' },
];

/** The letter that calls out anyone, or somebody by name: a theme, a few words and a term. */
export function ChallengeForm({ opponent, onClose }: { opponent: string; onClose: () => void }) {
  const navigate = useNavigate();
  const challenge = useChallenge();
  const call = useOpenCall();
  const themes = useThemes().data?.current ?? [];
  const [anyone, setAnyone] = useState(!opponent);
  const [slug, setSlug] = useState(opponent);
  const [theme, setTheme] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [stake, setStake] = useState<(typeof STAKES)[number]['value']>(0);
  const stakeLabel = useId();
  const [days, setDays] = useState(3);
  const [team, setTeam] = useState<string[]>([]);
  const daysLabel = useId();
  const sizeLabel = useId();
  const rival = slugOf(slug);
  const rivalLabel = useId();
  const size = anyone ? 1 : team.length + 1;
  const { error, isPending } = anyone ? call : challenge;
  const term = DAYS.find((entry) => entry.value === days)?.label ?? '';

  return (
    <form
      aria-label="Новий виклик"
      className="duel-form manuscript grid min-w-0 gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        const mine = { title, body, message: '' };
        if (anyone) {
          call.mutate({ ...mine, theme, writing_days: days, stake }, { onSuccess: onClose });
          return;
        }
        challenge.mutate(
          {
            opponent_slug: rival,
            ...mine,
            theme,
            stake: size > 1 ? 0 : stake,
            writing_days: days,
            team_size: size,
            teammates: team.map(slugOf),
          },
          { onSuccess: (duel) => void navigate(`/duels/${duel.id}`) },
        );
      }}
    >
      <FormSection title="Про що" text="Одна тема на двох: з неї все починається.">
        <TextField
          label="Тема"
          required
          minLength={3}
          maxLength={180}
          placeholder="Перший сніг"
          value={theme}
          onChange={(event) => {
            setTheme(event.target.value);
          }}
        />
        {themes.length ? (
          <div role="group" aria-label="Теми цього тижня" className="duel-hints">
            <span>Або візьми тему тижня:</span>
            {themes.map((one) => (
              <button
                key={one.id}
                type="button"
                aria-pressed={theme === one.title}
                onClick={() => {
                  setTheme(one.title);
                }}
              >
                {one.title}
              </button>
            ))}
          </div>
        ) : null}
      </FormSection>
      <FormSection
        title="Твій твір"
        text="Напиши одразу: суперник побачить його лише разом зі своїм."
      >
        <TextField
          label="Назва (можна без неї)"
          maxLength={180}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <TextArea
          label="Текст"
          required
          rows={10}
          maxLength={10000}
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
          }}
        />
      </FormSection>
      <FormSection title="З ким і доки" text="Кому кидаєш рукавичку і скільки часу на рядки.">
        <div role="radiogroup" aria-labelledby={rivalLabel} className="duel-days">
          <p id={rivalLabel} className="duel-caps">
            Кого викликаєш
          </p>
          <div>
            {RIVALS.map((entry) => (
              <label key={entry.label}>
                <input
                  type="radio"
                  name="rival"
                  className="sr-only"
                  checked={anyone === entry.anyone}
                  onChange={() => {
                    setAnyone(entry.anyone);
                  }}
                />
                <strong>{entry.label}</strong>
                <span>{entry.note}</span>
              </label>
            ))}
          </div>
        </div>
        {anyone ? null : (
          <>
            <div role="radiogroup" aria-labelledby={sizeLabel} className="duel-days">
              <p id={sizeLabel} className="duel-caps">
                Скільки на скільки
              </p>
              <div>
                {SIZES.map((entry) => (
                  <label key={entry.value}>
                    <input
                      type="radio"
                      name="team_size"
                      className="sr-only"
                      checked={size === entry.value}
                      onChange={() => {
                        // Whoever is typed already stays, as far as there is room.
                        setTeam(Array.from({ length: entry.value - 1 }, (_, at) => team[at] ?? ''));
                      }}
                    />
                    <strong>{entry.label}</strong>
                    <span>{entry.note}</span>
                  </label>
                ))}
              </div>
            </div>
            <PersonField
              label={size > 1 ? 'Капітан суперників' : 'Суперник'}
              slug={slug}
              onChange={setSlug}
            />
            <TeamFields team={team} onChange={setTeam} />
          </>
        )}
        {size === 1 ? (
          <div role="radiogroup" aria-labelledby={stakeLabel} className="duel-days">
            <p id={stakeLabel} className="duel-caps">
              Ставка в Іскорках
            </p>
            <div>
              {STAKES.map((entry) => (
                <label key={entry.value}>
                  <input
                    type="radio"
                    name="stake"
                    className="sr-only"
                    checked={stake === entry.value}
                    onChange={() => {
                      setStake(entry.value);
                    }}
                  />
                  <strong>{entry.label}</strong>
                  <span>{entry.note}</span>
                </label>
              ))}
            </div>
          </div>
        ) : null}
        <div role="radiogroup" aria-labelledby={daysLabel} className="duel-days">
          <p id={daysLabel} className="duel-caps">
            Часу на відповідь
          </p>
          <div>
            {DAYS.map((entry) => (
              <label key={entry.value}>
                <input
                  type="radio"
                  name="writing_days"
                  className="sr-only"
                  checked={days === entry.value}
                  onChange={() => {
                    setDays(entry.value);
                  }}
                />
                <strong>{entry.label}</strong>
                <span>{entry.note}</span>
              </label>
            ))}
          </div>
        </div>
      </FormSection>
      <FormFoot>
        <p className="duel-preview">
          {size > 1 ? 'Твоя команда' : 'Ти'} і{' '}
          <em>
            {size > 1 ? 'команда ' : ''}
            {anyone
              ? 'той, хто прийме першим,'
              : rival
                ? `@${rival}`
                : size > 1
                  ? 'суперника'
                  : 'твій суперник'}
          </em>{' '}
          напишете на тему <em>«{theme.trim() || '…'}»</em>. На відповідь — {term}.
          {size === 1 && stake
            ? ` Ставка ${String(stake)} ✦ з кожного, переможець забирає обидві.`
            : ''}
          {anyone
            ? ' Виклик чекатиме тиждень.'
            : size > 1
              ? ' Дуель почнеться, коли погодяться всі.'
              : ''}
        </p>
        {error ? <Notice tone="error" title={error.message} /> : null}
        <div className="flex flex-wrap justify-center gap-3">
          <Button type="submit" busy={isPending}>
            Кинути виклик
          </Button>
          <Button look="quiet" onClick={onClose}>
            Скасувати
          </Button>
        </div>
      </FormFoot>
    </form>
  );
}
