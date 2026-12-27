import '@/features/feedback/feedback.css';

import { useState } from 'react';

import { useMySuggestions, useSendSuggestion } from '@/features/feedback/api';
import {
  CATEGORIES,
  day,
  SUGGESTION_STATUSES,
  type SuggestionCategory,
} from '@/features/feedback/labels';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { SelectField, TextArea } from '@/shared/components/Field';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

export function SuggestPage() {
  return (
    <div className="workspace-content grid gap-6">
      <title>Запропонувати · Escapism</title>
      <Masthead
        title="Запропонувати"
        lead="Ідея, побажання чи незручність: напиши нам. Відповідь прийде в сповіщення."
      />
      <div className="fb-columns">
        <Form />
        <Mine />
      </div>
    </div>
  );
}

function Form() {
  const send = useSendSuggestion();
  const [category, setCategory] = useState<SuggestionCategory | ''>('');
  const [topic, setTopic] = useState('');
  const [body, setBody] = useState('');
  return (
    <section aria-label="Нова пропозиція">
      <h2>Нова пропозиція</h2>
      <form
        className="grid min-w-0 gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          send.mutate(
            { topic, body, category: category || null },
            {
              onSuccess: () => {
                setCategory('');
                setTopic('');
                setBody('');
              },
            },
          );
        }}
      >
        <TextField
          label="Тема"
          hint="Коротко, про що мова."
          required
          minLength={3}
          maxLength={120}
          value={topic}
          onChange={(event) => {
            setTopic(event.target.value);
          }}
        />
        <SelectField
          label="Категорія"
          hint="Необов'язково."
          value={category}
          onChange={(event) => {
            setCategory(event.target.value as SuggestionCategory | '');
          }}
        >
          <option value="">Без категорії</option>
          {Object.entries(CATEGORIES).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </SelectField>
        <TextArea
          label="Пропозиція"
          hint="Що змінити і чому так буде краще. Щонайменше 10 знаків."
          rows={6}
          required
          minLength={10}
          maxLength={3000}
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
          }}
        />
        {send.error ? <Notice tone="error" title={send.error.message} /> : null}
        {send.isSuccess ? <Notice tone="success" title="Дякуємо! Пропозицію надіслано." /> : null}
        <Button type="submit" busy={send.isPending} className="justify-self-start">
          Надіслати пропозицію
        </Button>
      </form>
    </section>
  );
}

function Mine() {
  const [limit, setLimit] = useState(20);
  const list = useMySuggestions(limit);
  return (
    <section aria-label="Мої пропозиції">
      <h2>Мої пропозиції</h2>
      {list.isError ? (
        <ErrorState compact title="Не вдалося завантажити" onRetry={() => void list.refetch()} />
      ) : !list.data ? (
        <Skeleton variant="block" count={2} />
      ) : list.data.items.length ? (
        <>
          <ul className="fb-cards">
            {list.data.items.map((item) => (
              <li key={item.id} className="fb-card">
                <p className="fb-meta">
                  {day(item.created_at)}
                  {item.category ? ` · ${CATEGORIES[item.category]}` : ''} ·{' '}
                  <strong>{SUGGESTION_STATUSES[item.status]}</strong>
                </p>
                <h3>{item.topic}</h3>
                <p className="fb-text">{item.body}</p>
                {item.reply ? <p className="fb-reply">{item.reply}</p> : null}
              </li>
            ))}
          </ul>
          {list.data.total > list.data.items.length && limit < 100 ? (
            <Button
              look="secondary"
              busy={list.isFetching}
              onClick={() => {
                setLimit(limit + 20);
              }}
            >
              Показати ще
            </Button>
          ) : null}
        </>
      ) : (
        <Empty title="Ти ще нічого не пропонуєш" />
      )}
    </section>
  );
}
