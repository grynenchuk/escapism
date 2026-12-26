import './editorial.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Feather, PenLine, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

import { lineChanges } from './diff';
import { findQuote } from './highlight';

type Editorial = components['schemas']['EditorialOut'];
type Proposal = components['schemas']['ProposalOut'];

const TEXT = '.wk-prose';

/** Lights up in the text what the notes are about, where the browser can do it without changing the text. */
function useQuotesLit(quotes: string[], body: string) {
  const key = quotes.join('\n\n');
  useEffect(() => {
    const article = document.querySelector(TEXT);
    if (!article || !('highlights' in CSS) || !key) return;
    const ranges = key
      .split('\n\n')
      .map((quote) => findQuote(article, quote))
      .filter((range) => range !== null);
    CSS.highlights.set('editorial', new Highlight(...ranges));
    return () => {
      CSS.highlights.delete('editorial');
    };
  }, [key, body]);
}

/** The lines selected in the text last: pressing a button drops the selection itself. */
function useSelected(active: boolean): [string, (text: string) => void] {
  const [selected, setSelected] = useState('');
  useEffect(() => {
    if (!active) return;
    const read = () => {
      const selection = window.getSelection();
      const text = selection?.toString().trim() ?? '';
      const article = document.querySelector(TEXT);
      if (text && selection?.anchorNode && article?.contains(selection.anchorNode)) {
        setSelected(text.slice(0, 500));
      }
    };
    document.addEventListener('selectionchange', read);
    return () => {
      document.removeEventListener('selectionchange', read);
    };
  }, [active]);
  return [selected, setSelected];
}

/** The editors' notes and their proposed version, under the text of a work whose author let them in. */
export function WorkEditorial({ slug, body, book }: { slug: string; body: string; book: boolean }) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['editorial', slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works/{slug}/editorial', { params: { path: { slug } } })),
  });
  const data: Editorial | undefined = query.data;
  useQuotesLit(data?.notes.map((note) => note.quote).filter(Boolean) ?? [], body);
  const remove = useMutation({
    mutationFn: (note_id: string) =>
      unwrap(api.DELETE('/api/v1/editorial/notes/{note_id}', { params: { path: { note_id } } })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['editorial', slug] }),
  });
  if (!data || (!data.notes.length && !data.can_edit && !data.proposal)) return null;
  const mayRemove = data.can_edit || data.is_author;

  return (
    <section className="edi" aria-labelledby="edi-title">
      <header className="edi-head">
        <Feather aria-hidden="true" size={20} />
        <h2 id="edi-title">Помітки редакції</h2>
      </header>

      {data.proposal ? (
        <Version slug={slug} body={body} proposal={data.proposal} author={data.is_author} />
      ) : null}

      {data.notes.length ? (
        <ol className="edi-notes">
          {data.notes.map((note) => (
            <li key={note.id}>
              {note.quote ? (
                <button
                  type="button"
                  className="edi-quote"
                  aria-label="Показати ці рядки в тексті"
                  onClick={() => {
                    const article = document.querySelector(TEXT);
                    const found = article && findQuote(article, note.quote);
                    found?.startContainer.parentElement?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'center',
                    });
                  }}
                >
                  {note.quote}
                </button>
              ) : null}
              <p>{note.body}</p>
              <footer>
                <span>
                  {note.editor} ·{' '}
                  <time dateTime={note.created_at}>
                    {new Date(note.created_at).toLocaleDateString('uk-UA')}
                  </time>
                </span>
                {mayRemove ? (
                  <button
                    type="button"
                    className="edi-remove"
                    aria-label="Прибрати помітку"
                    onClick={() => {
                      remove.mutate(note.id);
                    }}
                  >
                    <Trash2 aria-hidden="true" size={15} />
                  </button>
                ) : null}
              </footer>
            </li>
          ))}
        </ol>
      ) : (
        <p className="edi-quiet">Поміток ще немає.</p>
      )}

      {data.can_edit ? <Tools slug={slug} body={body} book={book} /> : null}
    </section>
  );
}

function Tools({ slug, body, book }: { slug: string; body: string; book: boolean }) {
  const client = useQueryClient();
  const [open, setOpen] = useState<'note' | 'version' | null>(null);
  const [quote, setQuote] = useSelected(true);
  const [note, setNote] = useState('');
  const [text, setText] = useState(body);
  const [comment, setComment] = useState('');
  const done = async () => {
    await client.invalidateQueries({ queryKey: ['editorial', slug] });
    setOpen(null);
  };
  const addNote = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/works/{slug}/editorial/notes', {
          params: { path: { slug } },
          body: { quote, body: note },
        }),
      ),
    onSuccess: async () => {
      setNote('');
      setQuote('');
      await done();
    },
  });
  const propose = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT('/api/v1/works/{slug}/editorial/proposal', {
          params: { path: { slug } },
          body: { body: text, comment },
        }),
      ),
    onSuccess: done,
  });

  return (
    <div className="edi-tools">
      <div className="edi-actions">
        <Button
          look="secondary"
          onClick={() => {
            setOpen(open === 'note' ? null : 'note');
          }}
        >
          <Feather aria-hidden="true" size={17} /> Додати помітку
        </Button>
        {book || !body ? null : (
          <Button
            look="secondary"
            onClick={() => {
              setText(body);
              setOpen(open === 'version' ? null : 'version');
            }}
          >
            <PenLine aria-hidden="true" size={17} /> Запропонувати свій варіант
          </Button>
        )}
      </div>

      {open === 'note' ? (
        <form
          className="edi-form"
          onSubmit={(event) => {
            event.preventDefault();
            addNote.mutate();
          }}
        >
          {quote ? (
            <p className="edi-quote">
              {quote}{' '}
              <button
                type="button"
                className="edi-link"
                onClick={() => {
                  setQuote('');
                }}
              >
                Про весь твір
              </button>
            </p>
          ) : (
            <p className="edi-quiet">Виділи рядки в тексті, щоб прив’язати помітку до них.</p>
          )}
          <label>
            Помітка
            <textarea
              required
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
              }}
            />
          </label>
          {addNote.isError ? <Notice tone="error" title={addNote.error.message} /> : null}
          <Button type="submit" busy={addNote.isPending}>
            Залишити помітку
          </Button>
        </form>
      ) : null}

      {open === 'version' ? (
        <form
          className="edi-form"
          onSubmit={(event) => {
            event.preventDefault();
            propose.mutate();
          }}
        >
          <label>
            Варіант редакції
            <textarea
              className="edi-text"
              required
              rows={14}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
              }}
            />
          </label>
          <label>
            Пояснення для автора
            <textarea
              rows={2}
              maxLength={1000}
              value={comment}
              onChange={(event) => {
                setComment(event.target.value);
              }}
            />
          </label>
          <p className="edi-quiet">
            Текст автора не зміниться, доки автор сам не прийме твій варіант.
          </p>
          {propose.isError ? <Notice tone="error" title={propose.error.message} /> : null}
          <Button type="submit" busy={propose.isPending} disabled={text === body}>
            Надіслати автору
          </Button>
        </form>
      ) : null}
    </div>
  );
}

function Version({
  slug,
  body,
  proposal,
  author,
}: {
  slug: string;
  body: string;
  proposal: Proposal;
  author: boolean;
}) {
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: (accept: boolean) =>
      unwrap(
        api.POST('/api/v1/works/{slug}/editorial/proposal/{proposal_id}', {
          params: { path: { slug, proposal_id: proposal.id } },
          body: { accept },
        }),
      ),
    onSettled: () =>
      Promise.all(
        ['editorial', 'work'].map((key) => client.invalidateQueries({ queryKey: [key, slug] })),
      ),
  });
  return (
    <div className="edi-version">
      <h3>
        Варіант редакції <small>від {proposal.editor}</small>
      </h3>
      {proposal.comment ? <p>{proposal.comment}</p> : null}
      <details open={author}>
        <summary>Що змінено</summary>
        <div className="edi-diff">
          {lineChanges(body, proposal.body).map((change, at) =>
            change.kind === 'same' ? (
              <p key={at}>{change.text}</p>
            ) : change.kind === 'removed' ? (
              <del key={at}>{change.text}</del>
            ) : (
              <ins key={at}>{change.text}</ins>
            ),
          )}
        </div>
      </details>
      {proposal.stale ? (
        <p className="edi-quiet">
          Текст змінився після цієї пропозиції, тож прийняти її вже не можна.
        </p>
      ) : null}
      {decide.isError ? <Notice tone="error" title={decide.error.message} /> : null}
      {author ? (
        <div className="edi-actions">
          {proposal.stale ? null : (
            <Button
              busy={decide.isPending}
              onClick={() => {
                decide.mutate(true);
              }}
            >
              Прийняти варіант
            </Button>
          )}
          <Button
            look="secondary"
            disabled={decide.isPending}
            onClick={() => {
              decide.mutate(false);
            }}
          >
            Залишити мій текст
          </Button>
        </div>
      ) : (
        <p className="edi-quiet">Чекає на рішення автора.</p>
      )}
    </div>
  );
}
