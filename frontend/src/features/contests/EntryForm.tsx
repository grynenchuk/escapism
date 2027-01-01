import '@/shared/components/manuscript.css';
import './entry-form.css';

import { type SyntheticEvent, useId, useRef, useState } from 'react';

import { keepIndents } from '@/shared/lib/indents';
import { touchScreen } from '@/shared/lib/touch';
import { useMe } from '@/features/auth/session';
import { ApiError } from '@/shared/api/errors';
import { Button } from '@/shared/components/Button';
import { TextArea } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';
import { OrnamentPicker } from '@/shared/components/OrnamentPicker';
import { TextField } from '@/shared/components/TextField';
import { withoutOrnaments } from '@/shared/lib/ornaments';
import { plural } from '@/shared/lib/plural';

import { useSaveEntry } from './api';
import { formatDate } from './labels';
import type { Contest, Entry } from './types';
import { Verse } from './Verse';

const MAX_BODY = 20_000;

/** A sheet for a poem, with the same poem beside it as readers will see it. */
export function EntryForm({
  contest,
  entry,
  onDone,
}: {
  contest: Contest;
  entry?: Entry;
  onDone: () => void;
}) {
  const author = useMe().data?.alias;
  const save = useSaveEntry(contest.slug, entry?.id);
  const [title, setTitle] = useState(entry?.title ?? '');
  const [body, setBody] = useState(entry?.body ?? '');
  const [local, setLocal] = useState<{ title?: string; body?: string }>({});
  const fields = save.error instanceof ApiError ? save.error.fields : {};

  const titleError = local.title ?? fields['title'];
  const bodyError = local.body ?? fields['body'];
  const verses = withoutOrnaments(body);
  const lines = verses.split('\n').filter((line) => line.trim()).length;
  const stanzas = verses.split(/\n\s*\n/).filter((part) => part.trim()).length;
  const field = useRef<HTMLTextAreaElement>(null);
  const heading = useId();

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const found = {
      ...(title.trim() ? {} : { title: 'Напиши назву.' }),
      ...(body.trim() ? {} : { body: 'Додай текст вірша.' }),
    };
    setLocal(found);
    if (Object.keys(found).length) return;
    save.mutate({ title: title.trim(), body: keepIndents(body) }, { onSuccess: onDone });
  };

  return (
    // Written like the other manuscript forms; the writer's own paper from the shop colours the leaf.
    <form
      noValidate
      onSubmit={submit}
      aria-labelledby={heading}
      className="manuscript poem-form writing-paper w-full min-w-0"
    >
      <header className="poem-form-head">
        <h2 id={heading}>{entry ? 'Змінити вірш' : 'Твій вірш'}</h2>
        <p>
          {entry
            ? 'Зміни побачать одразу після збереження.'
            : `Можна змінити або забрати до ${formatDate(contest.submissions_close_at)}.`}
        </p>
      </header>
      <div className="poem-form-fields">
        <TextField
          label="Назва вірша"
          className="poem-form-title"
          maxLength={180}
          value={title}
          placeholder="Наприклад, «Перший сніг»"
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus={!entry && !touchScreen()}
          error={titleError}
          onChange={(change) => {
            setTitle(change.target.value);
          }}
          onKeyDown={(press) => {
            // Enter goes on to the poem instead of sending an unfinished one.
            if (press.key !== 'Enter' || press.nativeEvent.isComposing) return;
            press.preventDefault();
            field.current?.focus();
          }}
        />
        <OrnamentPicker field={field} onChange={setBody} />
        <TextArea
          label="Текст"
          ref={field}
          rows={8}
          maxLength={MAX_BODY}
          value={body}
          placeholder="Кожен рядок — з нового рядка, строфи відділяй порожнім."
          error={bodyError}
          onChange={(change) => {
            setBody(change.target.value);
          }}
        />
      </div>
      {/* The same words as in the fields, set the way readers will see them. */}
      <div aria-hidden="true" className="poem-preview">
        <p className="poem-preview-label">Так побачать читачі</p>
        <Verse
          title={title.trim() || 'Без назви'}
          body={body.trim() ? body : 'Тут проступить твій вірш,\nрядок за рядком.'}
          empty={!body.trim()}
          author={author}
        />
      </div>
      {save.error ? <Notice tone="error" title={save.error.message} /> : null}
      <div className="poem-form-foot">
        <span>
          {lines
            ? `${String(lines)} ${plural(lines, 'рядок', 'рядки', 'рядків')} · ${String(stanzas)} ${plural(stanzas, 'строфа', 'строфи', 'строф')}`
            : null}
          {body.length > MAX_BODY - 500 ? ` · ще ${String(MAX_BODY - body.length)} знаків` : null}
        </span>
        <Button look="quiet" onClick={onDone}>
          Скасувати
        </Button>
        <Button type="submit" busy={save.isPending}>
          {entry ? 'Зберегти' : 'Подати вірш'}
        </Button>
      </div>
    </form>
  );
}
