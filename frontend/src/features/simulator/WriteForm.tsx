import './writing.css';

import { type SyntheticEvent, useId, useRef, useState } from 'react';

import { Button } from '@/shared/components/Button';
import { OrnamentPicker } from '@/shared/components/OrnamentPicker';
import { plural } from '@/shared/lib/plural';
import { askConfirm } from '@/shared/popups/popups';

import { type MoodId, moodOf, MOODS } from './moods';
import { Scene } from './Scene';

function measure(body: string) {
  const lines = body.split('\n').filter((line) => line.trim()).length;
  const words = body.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  return `${String(lines)} ${plural(lines, 'рядок', 'рядки', 'рядків')} · ${String(words)} ${plural(words, 'слово', 'слова', 'слів')}`;
}

/** Opening the desk starts from its top, wherever on the page the button was. */
function settle(heading: HTMLHeadingElement | null) {
  heading?.focus({ preventScroll: true });
  heading?.closest('form')?.scrollIntoView();
}

/** The way to the desk: this week's theme, already in its own light. */
export function WriteInvitation({
  topic,
  week,
  terms,
  progress,
  disabled,
  onOpen,
}: {
  topic: string;
  week: number;
  terms: string;
  progress: string;
  disabled: boolean;
  onOpen: () => void;
}) {
  const mood = moodOf(topic);
  return (
    <section
      className="sim-desk sim-invitation"
      data-mood={mood}
      aria-labelledby="sim-invite-title"
    >
      <Scene mood={mood} week={week} />
      <p className="sim-desk-kicker">Тема для натхнення</p>
      <h2 id="sim-invite-title" className="sim-desk-topic">
        {topic}
      </h2>
      <div className="sim-invitation-foot">
        <Button disabled={disabled} onClick={onOpen}>
          Сісти писати
        </Button>
        <p>
          {terms}
          <br />
          {progress}
        </p>
      </div>
    </section>
  );
}

export function WriteForm({
  topic,
  week,
  cost,
  busy,
  onSave,
  onClose,
}: {
  topic: string;
  week: number;
  cost: string;
  busy: boolean;
  onSave: (title: string, body: string, sheet: MoodId) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const [mood, setMood] = useState<MoodId>(() => moodOf(topic));
  const opening = MOODS.find((item) => item.id === mood)?.opening;

  return (
    <form
      className="sim-desk sim-writing"
      data-mood={mood}
      aria-labelledby={`${id}-topic`}
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        onSave(title, body, mood);
      }}
    >
      <Scene mood={mood} week={week} />
      <header>
        <p className="sim-desk-kicker">Час писати. Тема для натхнення</p>
        <h2 id={`${id}-topic`} ref={settle} tabIndex={-1} className="sim-desk-topic">
          {topic}
        </h2>
        <p className="sim-desk-note">Можна написати й про своє.</p>
      </header>

      <fieldset className="sim-moods">
        <legend>Аркуш</legend>
        {MOODS.map((item) => (
          <label key={item.id}>
            <input
              type="radio"
              className="sr-only"
              name={`${id}-mood`}
              checked={mood === item.id}
              onChange={() => {
                setMood(item.id);
              }}
            />
            <i className="sim-swatch" data-mood={item.id} aria-hidden="true" />
            {item.name}
          </label>
        ))}
      </fieldset>

      <div className="sim-sheet">
        <label className="sr-only" htmlFor={`${id}-title`}>
          Назва твору
        </label>
        <input
          id={`${id}-title`}
          className="sim-sheet-title"
          placeholder="Назва (необовʼязково)"
          aria-describedby={`${id}-title-hint`}
          maxLength={100}
          autoComplete="off"
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <p id={`${id}-title-hint`} className="sim-sheet-hint">
          Можна зберегти й без назви.
        </p>
        <label className="sr-only" htmlFor={`${id}-body`}>
          Твій текст, необов’язково
        </label>
        <OrnamentPicker field={field} onChange={setBody} />
        <textarea
          ref={field}
          id={`${id}-body`}
          className="sim-sheet-body"
          placeholder={opening}
          maxLength={12000}
          rows={10}
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
          }}
        />
        <p className="sim-sheet-count">{body.trim() ? measure(body) : 'Текст необов’язковий'}</p>
      </div>

      <footer>
        <div className="sim-row">
          <Button type="submit" busy={busy}>
            Зберегти твір
          </Button>
          <Button
            look="quiet"
            onClick={() => {
              if (!title && !body) {
                onClose();
                return;
              }
              void askConfirm({
                title: 'Повернутися без збереження?',
                message: 'Цей твір не буде збережено.',
                confirmLabel: 'Повернутися',
                danger: true,
              }).then((yes) => {
                if (yes) onClose();
              });
            }}
          >
            Назад
          </Button>
        </div>
        <p className="sim-desk-note">
          {cost}. Ігрова оцінка залежить від стану персонажа, а не оцінює твій текст.
        </p>
      </footer>
    </form>
  );
}
