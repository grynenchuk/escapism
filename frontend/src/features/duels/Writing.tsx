import '@/shared/components/manuscript.css';

import { useRef, useState } from 'react';

import { Button } from '@/shared/components/Button';
import { TextArea } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';
import { OrnamentPicker } from '@/shared/components/OrnamentPicker';
import { TextField } from '@/shared/components/TextField';

/** The sheet a text for a duel or a theme is written on. */
export function Writing({
  title,
  body,
  busy,
  saved,
  hint,
  onSave,
  action,
  titleOptional = false,
}: {
  title: string;
  body: string;
  busy: boolean;
  saved: boolean;
  hint: string;
  onSave: (title: string, body: string) => void;
  /** What the button says when the text does more than being saved. */
  action?: string;
  titleOptional?: boolean;
}) {
  const [draftTitle, setTitle] = useState(title);
  const [draft, setDraft] = useState(body);
  const field = useRef<HTMLTextAreaElement>(null);
  return (
    <form
      aria-label="Мій текст"
      className="duel-writing manuscript grid min-w-0 gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draftTitle, draft);
      }}
    >
      <TextField
        label={titleOptional ? 'Назва (можна без неї)' : 'Назва'}
        required={!titleOptional}
        maxLength={180}
        value={draftTitle}
        onChange={(event) => {
          setTitle(event.target.value);
        }}
      />
      <OrnamentPicker field={field} onChange={setDraft} />
      <TextArea
        label="Текст"
        ref={field}
        required
        rows={12}
        maxLength={10000}
        hint={hint}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
      />
      {saved ? <Notice tone="success" title="Текст подано" /> : null}
      <Button type="submit" className="justify-self-center" busy={busy}>
        {action ?? (title ? 'Зберегти зміни' : 'Подати текст')}
      </Button>
    </form>
  );
}
