import '@/pages/community/community.css';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock3, Send, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Skeleton } from '@/shared/components/Loader';
import { SearchField } from '@/shared/components/SearchField';
import { smooth } from '@/shared/lib/smooth';

type Work = components['schemas']['WorkCard'];

/** "Your story": pick a published work, add a line, and it is up for a day. */
export function NewStory({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [selectedWork, setSelectedWork] = useState('');
  const [workSearch, setWorkSearch] = useState('');
  const [caption, setCaption] = useState('');
  const storyWorks = useQuery({
    queryKey: ['catalogue', 'story-picker', workSearch.trim()],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works', { params: { query: { q: workSearch.trim(), limit: 50 } } })),
    // The old list stays while the next one loads, so the dialog does not jump on each letter.
    placeholderData: keepPreviousData,
  });
  const selectedWorkQuery = useQuery({
    queryKey: ['work', 'story-picker', selectedWork],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug: selectedWork } } })),
    enabled: Boolean(selectedWork),
  });
  const createStory = useMutation({
    mutationFn: (body: { work_slug: string; caption: string }) =>
      unwrap(api.POST('/api/v1/stories', { body })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['stories'] });
      onClose();
    },
  });
  return (
    <StoryComposer
      works={[
        ...(storyWorks.data?.items ?? []),
        ...(selectedWorkQuery.data &&
        !storyWorks.data?.items.some((work) => work.slug === selectedWorkQuery.data.slug)
          ? [selectedWorkQuery.data]
          : []),
      ]}
      loading={storyWorks.isPending || (Boolean(selectedWork) && selectedWorkQuery.isPending)}
      error={
        createStory.error instanceof Error
          ? createStory.error.message
          : storyWorks.isError
            ? 'Не вдалося завантажити твори. Спробуй ще раз.'
            : null
      }
      pending={createStory.isPending}
      workSlug={selectedWork}
      workSearch={workSearch}
      caption={caption}
      onWorkChange={setSelectedWork}
      onWorkSearch={setWorkSearch}
      onCaptionChange={setCaption}
      onClose={onClose}
      onSubmit={() => {
        if (!selectedWork) return;
        createStory.mutate({ work_slug: selectedWork, caption });
      }}
    />
  );
}

function StoryComposer({
  works,
  loading,
  error,
  pending,
  workSlug,
  workSearch,
  caption,
  onWorkChange,
  onWorkSearch,
  onCaptionChange,
  onClose,
  onSubmit,
}: {
  works: Work[] | undefined;
  loading: boolean;
  error: string | null;
  pending: boolean;
  workSlug: string;
  workSearch: string;
  caption: string;
  onWorkChange: (slug: string) => void;
  onWorkSearch: (query: string) => void;
  onCaptionChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal title="Поділитися твором" onClose={onClose}>
      <form
        className="cm-story-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <SearchField
          label="Знайти твір"
          placeholder="Назва або автор"
          value={workSearch}
          onChange={onWorkSearch}
        />
        <label>
          Твір
          <select
            value={workSlug}
            onChange={(event) => {
              onWorkChange(event.target.value);
            }}
            required
          >
            <option value="">Обери опублікований твір</option>
            {works?.map((work) => (
              <option key={work.id} value={work.slug}>
                {work.title} · {work.author.alias}
              </option>
            ))}
          </select>
        </label>
        <label>
          Твій підпис <span>необов’язково</span>
          <textarea
            value={caption}
            maxLength={240}
            rows={3}
            placeholder="Чому варто прочитати?"
            onChange={(event) => {
              onCaptionChange(event.target.value);
            }}
          />
        </label>
        <p className="cm-story-note">
          <Clock3 aria-hidden="true" size={15} /> Історія буде видима у спільноті 24 години.
        </p>
        {!loading && works?.length === 0 ? (
          <p className="cm-story-note">
            {workSearch.trim()
              ? 'Нічого не знайшли. Спробуй іншу назву або автора.'
              : 'Опубліковані твори з’являться тут для поширення.'}
          </p>
        ) : null}
        {loading ? <Skeleton variant="line" count={2} label="Завантажуємо твори…" /> : null}
        {error ? (
          <p className="cm-story-error" role="alert">
            {error}
          </p>
        ) : null}
        <footer>
          <button type="button" className="cm-story-cancel" onClick={onClose}>
            Скасувати
          </button>
          <button
            type="submit"
            className="cm-story-publish"
            disabled={pending || loading || !works?.length}
          >
            <Send aria-hidden="true" size={15} /> Поділитися
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const close = () => {
    smooth(onClose);
  };
  return (
    <dialog ref={ref} className="cm-dialog" aria-label={title} onClose={close}>
      <header>
        <h2>{title}</h2>
        <button type="button" aria-label="Закрити" onClick={close}>
          <X aria-hidden="true" size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
