import './draft.css';
import './fit.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Circle,
  Eye,
  ImagePlus,
  Maximize2,
  Minimize2,
  Save,
  Send,
  Settings2,
  Trash2,
} from 'lucide-react';
import { type CSSProperties, Fragment, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { PaperChoice } from '@/features/economy/PaperChoice';
import { hue } from '@/features/shell/AppShell';
import { useStoryThings } from '@/features/stories/things';
import type { Align } from '@/features/works/align';
import { FramePicker } from '@/features/works/FramePicker';
import { isPoetry } from '@/pages/reader/leafKind';
import { refreshReading } from '@/features/works/refresh';
import { type Frame, FREE_FRAMES } from '@/features/works/WorkFrame';
import { shrinkImage } from '@/shared/lib/shrinkImage';
import { isShortcut } from '@/shared/lib/shortcut';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { coverImage } from '@/shared/lib/coverImage';
import { withoutOrnaments } from '@/shared/lib/ornaments';
import { plural } from '@/shared/lib/plural';
import { genresOf, rubricOf, topRubrics } from '@/shared/lib/rubrics';
import { FEEDBACK, type FeedbackWanted, PUBLICATION_MODES } from '@/shared/lib/workDetails';
import { FormatBar } from '@/shared/components/FormatBar';
import { RichField, type RichFieldElement } from '@/shared/components/RichField';
import { askConfirm } from '@/shared/popups/popups';

import { BookTools } from './BookTools';
import { WorkVoice } from './WorkVoice';

type WorkDraft = components['schemas']['WorkDraft'];
type Category = components['schemas']['CategoryOut'];

const FORMAT_LABEL = { post: 'Допис', article: 'Стаття', book: 'Книжка' } as const;

// Статус твору (чернетка чи опублікований) — окремо від стану збереження в шапці.
const STATUS_INFO = {
  draft: {
    label: 'Чернетка',
    hint: 'Поки що видно лише тобі. Зберігається автоматично.',
  },
  published: {
    label: 'Опубліковано',
    hint: 'Бачать читачі. Зміни зберігай вручну кнопкою «Зберегти зміни».',
  },
} as const;

const EDITION_FIELDS = [
  { name: 'publisher', label: 'Видавництво', type: 'text', max: 180, placeholder: 'За наявності' },
  {
    name: 'edition_info',
    label: 'Про видання',
    type: 'text',
    max: 1000,
    placeholder: 'Рік, серія',
  },
  { name: 'isbn', label: 'ISBN', type: 'text', max: 32, placeholder: '' },
  { name: 'purchase_url', label: 'Де придбати', type: 'url', max: 500, placeholder: 'https://…' },
  { name: 'reading_url', label: 'Де читати', type: 'url', max: 500, placeholder: 'https://…' },
] as const;

function webAddress(value: string): string {
  return /^https?:\/\/\S+$/.test(value.trim()) ? value.trim() : '';
}

/** Takes the writer to a field; the phone layout keeps the settings below the text. */
function goTo(id: string) {
  const field = document.getElementById(id);
  field?.scrollIntoView({ block: 'center' });
  field?.focus({ preventScroll: true });
}

function words(text: string): number {
  const said = withoutOrnaments(text).trim();
  return said ? said.split(/\s+/).length : 0;
}

export function DraftEditorPage() {
  const { work_id: workId = '' } = useParams();
  const draft = useQuery({
    queryKey: ['my-work', workId],
    queryFn: () =>
      unwrap(api.GET('/api/v1/me/works/{work_id}', { params: { path: { work_id: workId } } })),
  });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => unwrap(api.GET('/api/v1/categories')),
  });
  if (draft.isPending) return <Loader full label="Відкриваємо чернетку…" />;
  if (draft.isError)
    return (
      <Notice tone="error" title="Не вдалося відкрити чернетку">
        <Link to="/author">Повернутися до майстерні</Link>
      </Notice>
    );
  return <DraftEditor work={draft.data} categories={categories.data ?? []} />;
}

/** The server keeps a cover no taller than 1800. */
const FOR_COVER = { light: 300 * 1024, sides: [1800, 1500, 1200], webp: true };

function DraftEditor({ work, categories }: { work: WorkDraft; categories: Category[] }) {
  const person = useMe().data;
  const client = useQueryClient();
  const navigate = useNavigate();
  const [title, setTitle] = useState(work.unnamed ? '' : work.title);
  const [summary, setSummary] = useState(work.summary);
  const [body, setBody] = useState(work.body);
  const [categoryId, setCategoryId] = useState(work.category_id ?? '');
  const [tags, setTags] = useState(work.tags.join(', '));
  const [feedback, setFeedback] = useState<FeedbackWanted>(work.feedback_wanted);
  const [edition, setEdition] = useState(work.edition);
  // A frame may be tried before it is bought; until then the work keeps the one it has.
  const [tried, setTried] = useState<Frame>(work.frame);
  const things = useStoryThings();
  const [align, setAlign] = useState<Align>(work.align);
  const [lines, setLines] = useState<Align>(work.line_align);
  const [focus, setFocus] = useState(false);
  const [voicing, setVoicing] = useState(false);
  // A picture that does not load leaves the drawn cover with the title, not an empty box.
  const [brokenCover, setBrokenCover] = useState<string | null>(null);
  const coverUrl = work.cover_url === brokenCover ? null : work.cover_url;
  const isBook = work.format === 'book';
  const chapters = useQuery({
    queryKey: ['chapters', work.id],
    enabled: isBook,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/me/works/{work_id}/chapters', { params: { path: { work_id: work.id } } }),
      ),
  });
  const firstChapter = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/manage/works/{work_id}/chapters', {
          params: { path: { work_id: work.id } },
          body: { title: '' },
        }),
      ),
    onSuccess: async (chapter) => {
      await client.invalidateQueries({ queryKey: ['chapters', work.id] });
      await navigate(`/author/works/${work.id}/chapters?chapter=${chapter.id}`);
    },
  });
  const [saved, setSaved] = useState({
    title: work.unnamed ? '' : work.title,
    summary: work.summary,
    body: work.body,
    categoryId: work.category_id ?? '',
    tags: work.tags.join(', '),
    feedback: work.feedback_wanted,
    edition: work.edition,
    frame: work.frame,
    align: work.align,
    lines: work.line_align,
  });
  const allowed =
    !tried ||
    tried === saved.frame ||
    FREE_FRAMES.some(([id]) => id === tried) ||
    things.find('frame', tried)?.owned;
  const frame = allowed ? tried : saved.frame;
  const dirty =
    title !== saved.title ||
    summary !== saved.summary ||
    body !== saved.body ||
    categoryId !== saved.categoryId ||
    tags !== saved.tags ||
    feedback !== saved.feedback ||
    frame !== saved.frame ||
    align !== saved.align ||
    lines !== saved.lines ||
    JSON.stringify(edition) !== JSON.stringify(saved.edition);
  const snapshot = {
    title,
    summary,
    body,
    categoryId,
    tags,
    feedback,
    edition,
    frame,
    align,
    lines,
  };

  const rubricId = rubricOf(categories, categoryId);
  const genres = genresOf(categories, rubricId);
  const save = useMutation({
    mutationFn: (changes: typeof snapshot) =>
      unwrap(
        api.PATCH('/api/v1/manage/works/{work_id}', {
          params: { path: { work_id: work.id } },
          body: {
            title: changes.title,
            summary: changes.summary,
            body: changes.body,
            category_id: changes.categoryId,
            tags: changes.tags.split(',').filter((tag) => tag.trim()),
            feedback_wanted: changes.feedback,
            frame: changes.frame,
            align: changes.align,
            line_align: changes.lines,
            // A half-typed address is not saved yet: the server refuses it.
            edition: {
              ...changes.edition,
              purchase_url: webAddress(changes.edition.purchase_url),
              reading_url: webAddress(changes.edition.reading_url),
            },
          },
        }),
      ),
    onSuccess: (updated, changes) => {
      setSaved(changes);
      client.setQueryData(['my-work', work.id], updated);
      // Not waited for: publishing goes on right after this.
      void client.invalidateQueries({ queryKey: ['my-works'] });
      void refreshReading(client);
    },
  });
  function editionChange(changes: Partial<typeof edition>) {
    if (save.isError) save.reset();
    setEdition((current) => ({ ...current, ...changes }));
  }
  const cover = useMutation({
    mutationFn: async (chosen: File | null) => {
      const params = { path: { work_id: work.id } };
      // A photo of several megabytes is made as small as a cover here, not on the way and on the server.
      const file = chosen && (await shrinkImage(chosen, FOR_COVER));
      return unwrap(
        file
          ? api.PUT('/api/v1/manage/works/{work_id}/cover', {
              params,
              // The picture itself is the body.
              body: '',
              bodySerializer: () => file,
              headers: { 'Content-Type': file.type },
            })
          : api.DELETE('/api/v1/manage/works/{work_id}/cover', { params }),
      );
    },
    onSuccess: async (updated) => {
      client.setQueryData(['my-work', work.id], updated);
      void refreshReading(client);
      await client.invalidateQueries({ queryKey: ['my-works'] });
    },
  });
  const remove = useMutation({
    mutationFn: () =>
      unwrap(
        api.DELETE('/api/v1/manage/works/{work_id}', { params: { path: { work_id: work.id } } }),
      ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['my-works'] });
      await navigate('/author');
    },
  });
  const publish = useMutation({
    mutationFn: async () => {
      // The last words typed go out too, without waiting for the autosave.
      if (dirty) await save.mutateAsync(snapshot);
      return unwrap(
        api.POST('/api/v1/manage/works/{work_id}/publish', {
          params: { path: { work_id: work.id } },
        }),
      );
    },
    onSuccess: async (published) => {
      void client.invalidateQueries({ queryKey: ['my-works'] });
      await navigate(`/works/${published.slug}`);
    },
  });

  const { mutate, isPending: saving, isError: failed } = save;

  // Drafts save as you write. Published work stays manual so edits are deliberate.
  useEffect(() => {
    if (work.status !== 'draft' || !dirty || saving || failed) return;
    const timer = window.setTimeout(() => {
      mutate({ title, summary, body, categoryId, tags, feedback, edition, frame, align, lines });
    }, 1_200);
    return () => {
      window.clearTimeout(timer);
    };
  }, [
    align,
    lines,
    body,
    categoryId,
    dirty,
    edition,
    failed,
    feedback,
    frame,
    saving,
    mutate,
    summary,
    tags,
    title,
    work.status,
  ]);

  // Leaving within the autosave delay must not lose the last words of a draft.
  const unsaved = useRef<typeof snapshot | null>(null);
  const bodyField = useRef<RichFieldElement>(null);
  useEffect(() => {
    unsaved.current =
      work.status === 'draft' && dirty && !remove.isPending && !remove.isSuccess
        ? { title, summary, body, categoryId, tags, feedback, edition, frame, align, lines }
        : null;
  });
  useEffect(
    () => () => {
      if (unsaved.current) mutate(unsaved.current);
    },
    [mutate],
  );
  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty, saving]);

  // Ctrl/Cmd+S saves immediately, Esc leaves focus mode.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isShortcut(event, 's')) {
        event.preventDefault();
        if (dirty && !saving)
          mutate({
            title,
            summary,
            body,
            categoryId,
            tags,
            feedback,
            edition,
            frame,
            align,
            lines,
          });
      }
      if (event.key === 'Escape') setFocus(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [
    align,
    lines,
    body,
    categoryId,
    dirty,
    edition,
    feedback,
    frame,
    saving,
    mutate,
    summary,
    tags,
    title,
  ]);

  const count = words(body);
  const minutes = Math.max(1, Math.round(count / 200));
  const hasText =
    Boolean(body.trim()) ||
    (isBook && (chapters.isError || chapters.data?.some((chapter) => chapter.body.trim())));
  const checklist = [
    { label: isBook ? 'Текст або розділ' : 'Текст', done: Boolean(hasText), field: 'work-body' },
    { label: 'Обкладинка', done: Boolean(work.cover_url), field: 'work-cover' },
    { label: 'Короткий опис', done: Boolean(summary.trim()), field: 'work-summary' },
    { label: 'Голос', done: work.voice !== null, field: 'work-voice' },
    { label: 'Рубрика', done: Boolean(categoryId), field: 'work-category' },
  ];
  const error = save.error ?? publish.error ?? remove.error;
  const canPublish = Boolean(person?.may_publish_directly && person.is_public);
  const status = save.isPending
    ? 'Зберігаємо…'
    : save.isError
      ? 'Не вдалося зберегти'
      : dirty
        ? 'Є незбережені зміни'
        : save.isSuccess
          ? `Збережено о ${new Date(save.data.updated_at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}`
          : 'Усе збережено';

  return (
    <form
      className={`draft ${focus ? 'is-focus' : ''}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (dirty && !save.isPending) save.mutate(snapshot);
      }}
    >
      <header className="draft-bar">
        <Link
          to="/author"
          onClick={(event) => {
            const lost = work.status === 'published' && dirty;
            // A click that opens a new tab leaves this page, and its changes, where they are.
            const elsewhere = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
            if (!lost || elsewhere || event.button !== 0) return;
            event.preventDefault();
            void askConfirm({
              title: 'Вийти без збереження?',
              message: 'Зміни не збережені.',
              confirmLabel: 'Вийти',
              danger: true,
            }).then((yes) => {
              if (yes) void navigate('/author');
            });
          }}
          className="draft-back"
          aria-label="До майстерні"
        >
          <ArrowLeft aria-hidden="true" size={18} />
          <span>Майстерня</span>
        </Link>
        <span
          className={`draft-state ${dirty || save.isPending || save.isError ? 'is-dirty' : 'is-clean'}`}
          role="status"
        >
          {dirty || save.isPending || save.isError ? (
            <span className="draft-dot" />
          ) : (
            <Check aria-hidden="true" size={15} />
          )}
          <span className="draft-state-text">{status}</span>
        </span>
        <span className="draft-bar-gap" />
        <span className="draft-bar-count">
          {count.toLocaleString('uk-UA')} {plural(count, 'слово', 'слова', 'слів')}
          {count ? ` · ${String(minutes)} хв читання` : null}
        </span>
        <button
          type="button"
          className="draft-icon"
          aria-pressed={focus}
          aria-label={focus ? 'Вийти з режиму фокусу' : 'Режим фокусу'}
          title="Режим фокусу"
          onClick={() => {
            setFocus(!focus);
          }}
        >
          {focus ? (
            <Minimize2 aria-hidden="true" size={18} />
          ) : (
            <Maximize2 aria-hidden="true" size={18} />
          )}
        </button>
        <button
          type="button"
          className="draft-icon draft-to-settings"
          aria-label="До налаштувань і публікації"
          title="Налаштування і публікація"
          onClick={() => {
            setFocus(false);
            document.getElementById('work-settings')?.scrollIntoView();
          }}
        >
          <Settings2 aria-hidden="true" size={18} />
        </button>
        {/* A draft saves itself: the button is there for published work, and to try again. */}
        {work.status === 'published' || save.isError ? (
          <button
            type="submit"
            className="feed-pill draft-save"
            aria-keyshortcuts="Control+S Meta+S"
            disabled={save.isPending || !dirty}
          >
            <Save aria-hidden="true" size={16} />{' '}
            {save.isError ? (
              'Ще раз'
            ) : (
              <>
                Зберегти<span className="draft-save-more"> зміни</span>
              </>
            )}
          </button>
        ) : null}
      </header>
      {error ? <Notice tone="error" title={error.message} /> : null}
      {work.hidden_reason ? (
        <Notice tone="warning" title="Адміністрація приховала цей твір">
          Читачі його не бачать. Причина: {work.hidden_reason}
        </Notice>
      ) : null}

      <div className="draft-layout">
        <div className="draft-paper">
          <section className="draft-sheet writing-paper" aria-label="Текст">
            <p className="draft-kicker">
              <span className="draft-chip">{FORMAT_LABEL[work.format]}</span>
              <span
                className={`draft-status-chip is-${work.status}`}
                title={STATUS_INFO[work.status].hint}
              >
                {STATUS_INFO[work.status].label}
              </span>
            </p>
            <label htmlFor="work-title" className="sr-only">
              Назва
            </label>
            <textarea
              id="work-title"
              className="draft-title"
              value={title}
              maxLength={180}
              rows={1}
              placeholder="Назва (необовʼязково)"
              aria-describedby={title.trim() ? undefined : 'work-title-hint'}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                document.getElementById('work-body')?.focus();
              }}
              onChange={(event) => {
                if (save.isError) save.reset();
                setTitle(event.target.value.replace(/\n/g, ' '));
              }}
            />
            {title.trim() ? null : (
              <p id="work-title-hint" className="draft-title-hint">
                Можна писати без назви. Додати її можна будь-коли.
              </p>
            )}
            {isBook && chapters.isSuccess ? (
              <div className="draft-chapter-cta">
                {chapters.data.length ? (
                  <Link to={`/author/works/${work.id}/chapters`} className="feed-pill">
                    <BookOpen aria-hidden="true" size={16} />
                    {chapters.data.some((chapter) => chapter.word_count)
                      ? 'Продовжити розділи'
                      : 'Писати перший розділ'}
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="feed-pill"
                    disabled={firstChapter.isPending}
                    onClick={() => {
                      firstChapter.mutate();
                    }}
                  >
                    <BookOpen aria-hidden="true" size={16} />
                    Почати перший розділ
                  </button>
                )}
                <small className="draft-note">Основний текст книжки пишеться в розділах.</small>
                <BookTools workId={work.id} />
                {firstChapter.isError ? (
                  <Notice tone="error" title={firstChapter.error.message} />
                ) : null}
              </div>
            ) : null}
            <WorkVoice work={work} author={person?.alias ?? ''} onBusy={setVoicing} />
            <FormatBar
              field={bodyField}
              always
              links
              ornaments
              onChange={(next) => {
                if (save.isError) save.reset();
                setBody(next);
              }}
            />
            <RichField
              field={bodyField}
              aria-label="Текст"
              id="work-body"
              className="draft-body"
              value={body}
              maxLength={200_000}
              placeholder={
                isBook
                  ? 'Вступ до книжки, якщо він потрібен. Розділи пишуться окремо…'
                  : 'Почни з першого речення. Решта прийде сама…'
              }
              onChange={(next) => {
                if (save.isError) save.reset();
                setBody(next);
              }}
            />
            <footer className="draft-count">
              <span>{body.length.toLocaleString('uk-UA')} / 200 000 знаків</span>
              <span>
                <kbd>Ctrl</kbd> + <kbd>S</kbd> — зберегти зараз
              </span>
            </footer>
          </section>
        </div>

        <aside id="work-settings" className="draft-side" aria-label="Налаштування твору">
          <section className="draft-card" aria-labelledby="publish-heading">
            <h2 id="publish-heading">
              {work.status === 'published' ? 'Опубліковано' : 'Публікація'}
            </h2>
            <p className="draft-note">{STATUS_INFO[work.status].hint}</p>
            {work.status === 'draft' ? (
              <ul className="draft-checklist">
                {checklist.map((item) => (
                  <li key={item.field}>
                    <button
                      type="button"
                      className={item.done ? 'is-done' : ''}
                      onClick={() => {
                        goTo(item.field);
                      }}
                    >
                      {item.done ? (
                        <Check aria-hidden="true" size={15} />
                      ) : (
                        <Circle aria-hidden="true" size={15} />
                      )}
                      {item.label}
                      <span className="sr-only">{item.done ? ' — готово' : ' — ще немає'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {work.status === 'published' ? (
              <Link to={`/works/${work.slug}`} className="feed-ghost">
                <Eye aria-hidden="true" size={15} /> Як бачать читачі
              </Link>
            ) : canPublish ? (
              <>
                <button
                  type="button"
                  className="feed-pill"
                  disabled={save.isPending || publish.isPending || voicing || !hasText}
                  onClick={() => {
                    if (save.isError) save.reset();
                    publish.mutate();
                  }}
                >
                  <Send aria-hidden="true" size={16} />
                  {publish.isPending ? 'Публікуємо…' : 'Опублікувати'}
                </button>
                <small className="draft-note">Обов’язкові лише назва й текст.</small>
              </>
            ) : (
              <p className="draft-note">
                Відкрий профіль, щоб читачі могли побачити опублікований текст.
                {person && !person.is_public ? (
                  <>
                    {' '}
                    <Link to="/account">Відкрити профіль</Link>
                  </>
                ) : null}
              </p>
            )}
          </section>

          {isBook ? (
            <section className="draft-card" aria-labelledby="chapters-heading">
              <h2 id="chapters-heading">
                Розділи{chapters.data?.length ? ` · ${String(chapters.data.length)}` : ''}
              </h2>
              {chapters.data?.length ? (
                <ol className="draft-toc">
                  {chapters.data.map((chapter) => (
                    <li key={chapter.id}>
                      <Link to={`/author/works/${work.id}/chapters?chapter=${chapter.id}`}>
                        <span>{chapter.title || `Розділ ${String(chapter.position)}`}</span>
                        <small>
                          {chapter.word_count.toLocaleString('uk-UA')}{' '}
                          {plural(chapter.word_count, 'слово', 'слова', 'слів')}
                        </small>
                      </Link>
                    </li>
                  ))}
                </ol>
              ) : chapters.isSuccess ? (
                <p className="draft-note">Тут буде зміст книжки.</p>
              ) : null}
              <Link to={`/author/works/${work.id}/chapters`} className="feed-ghost">
                <BookOpen aria-hidden="true" size={15} />
                {chapters.data?.length ? 'Писати розділи' : 'Почати перший розділ'}
              </Link>
            </section>
          ) : null}

          <section className="draft-card" aria-labelledby="about-heading">
            <h2 id="about-heading">Про твір</h2>
            <div className="draft-cover-row">
              <span
                className={`feed-cover draft-cover ${coverUrl ? 'has-picture' : ''}`}
                style={{ '--h': hue(title || work.id), ...coverImage(coverUrl) } as CSSProperties}
              >
                <span>{title || 'Без назви'}</span>
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt=""
                    hidden
                    onError={() => {
                      setBrokenCover(coverUrl);
                    }}
                  />
                ) : null}
              </span>
              <div>
                <input
                  id="work-cover"
                  className="sr-only"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-describedby="work-cover-hint"
                  disabled={cover.isPending}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    // Cleared, so that picking the same file again tries again.
                    event.target.value = '';
                    if (file) cover.mutate(file);
                  }}
                />
                <label htmlFor="work-cover" className="draft-upload">
                  <ImagePlus aria-hidden="true" size={15} />
                  {cover.isPending
                    ? 'Завантажуємо…'
                    : work.cover_url
                      ? 'Замінити обкладинку'
                      : 'Додати обкладинку'}
                </label>
                <small id="work-cover-hint" className="draft-note">
                  JPEG, PNG або WebP, до 8 МБ
                </small>
                {work.cover_url ? (
                  <button
                    type="button"
                    className="draft-delete"
                    disabled={cover.isPending}
                    onClick={() => {
                      cover.mutate(null);
                    }}
                  >
                    <Trash2 aria-hidden="true" size={15} /> Прибрати
                  </button>
                ) : null}
              </div>
            </div>
            {cover.isError ? <Notice tone="error" title={cover.error.message} /> : null}
            <label htmlFor="work-summary">Короткий опис</label>
            <textarea
              id="work-summary"
              value={summary}
              maxLength={800}
              rows={4}
              placeholder="Кілька речень, які покличуть читача"
              onChange={(event) => {
                if (save.isError) save.reset();
                setSummary(event.target.value);
              }}
            />
            <small className="draft-limit">{summary.length} / 800</small>
            <label htmlFor="work-category">Рубрика</label>
            <select
              id="work-category"
              value={rubricId}
              onChange={(event) => {
                if (save.isError) save.reset();
                setCategoryId(event.target.value);
              }}
            >
              <option value="">Без рубрики</option>
              {topRubrics(categories).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
            {genres.length ? (
              <>
                <label htmlFor="work-genre">Підвид</label>
                <select
                  id="work-genre"
                  value={categoryId}
                  onChange={(event) => {
                    if (save.isError) save.reset();
                    setCategoryId(event.target.value);
                  }}
                >
                  <option value={rubricId}>Без підвиду</option>
                  {genres.map((genre) => (
                    <option key={genre.id} value={genre.id}>
                      {genre.label}
                    </option>
                  ))}
                </select>
              </>
            ) : null}
            <label htmlFor="work-tags">Мітки</label>
            <input
              id="work-tags"
              value={tags}
              maxLength={300}
              placeholder="весна, місто"
              aria-describedby="work-tags-hint"
              onChange={(event) => {
                if (save.isError) save.reset();
                setTags(event.target.value);
              }}
            />
            <small id="work-tags-hint" className="draft-note">
              До восьми, через кому
            </small>
            <label htmlFor="work-feedback">Який відгук хочеш отримати?</label>
            <select
              id="work-feedback"
              value={feedback}
              onChange={(event) => {
                if (save.isError) save.reset();
                setFeedback(event.target.value as FeedbackWanted);
              }}
            >
              <option value="">Не вказувати</option>
              {FEEDBACK.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.ask}
                </option>
              ))}
            </select>
          </section>

          {isBook ? (
            <section className="draft-card" aria-labelledby="edition-heading">
              <h2 id="edition-heading">Видання</h2>
              <label htmlFor="edition-mode">Формат</label>
              <select
                id="edition-mode"
                value={edition.publication_mode}
                onChange={(event) => {
                  const mode = event.target.value as typeof edition.publication_mode;
                  editionChange({ publication_mode: mode });
                }}
              >
                {PUBLICATION_MODES.map((mode) => (
                  <option key={mode.id} value={mode.id}>
                    {mode.label}
                  </option>
                ))}
              </select>
              {EDITION_FIELDS.map((field) => (
                <Fragment key={field.name}>
                  <label htmlFor={`edition-${field.name}`}>{field.label}</label>
                  <input
                    id={`edition-${field.name}`}
                    type={field.type}
                    value={edition[field.name]}
                    maxLength={field.max}
                    placeholder={field.placeholder}
                    onChange={(event) => {
                      editionChange({ [field.name]: event.target.value });
                    }}
                  />
                </Fragment>
              ))}
            </section>
          ) : null}

          <FramePicker
            lines={lines}
            onLines={(next) => {
              if (save.isError) save.reset();
              setLines(next);
            }}
            verse={isPoetry({
              category: categories.find((one) => one.id === categoryId) ?? null,
              excerpt: body,
            })}
            align={align}
            onAlign={(next) => {
              if (save.isError) save.reset();
              setAlign(next);
            }}
            frame={tried}
            kept={saved.frame}
            text={body.trim() ? body : (chapters.data?.find((one) => one.body.trim())?.body ?? '')}
            things={things}
            onPick={(next) => {
              if (save.isError) save.reset();
              setTried(next);
            }}
          />

          <PaperChoice />

          <button
            type="button"
            className="draft-delete"
            disabled={remove.isPending}
            onClick={() => {
              void askConfirm({
                title: 'Видалити цей твір?',
                message: 'Цю дію не можна скасувати.',
                confirmLabel: 'Видалити',
                danger: true,
              }).then((yes) => {
                if (yes) remove.mutate();
              });
            }}
          >
            <Trash2 aria-hidden="true" size={15} /> Видалити твір
          </button>
        </aside>
      </div>
    </form>
  );
}
