import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookMarked, Heart, PenLine, Pin, PinOff, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import { DotsMenu } from '@/shared/components/DotsMenu';
import { askConfirm, showMessage } from '@/shared/popups/popups';

import { Likers } from './Likers';

interface Work {
  id: string;
  slug: string;
  title: string;
  format: string;
  /** At the top of the author's page. */
  pinned: boolean;
  author: { slug: string };
}

/**
 * The three dots on one's own work: edit it, pin it or delete it, wherever it is met. Nobody else sees them.
 * A native popover, so it stands above cards and windows alike and closes on a tap beside it.
 */
export function WorkMenu({
  work,
  className = '',
  onDeleted,
}: {
  work: Work;
  className?: string;
  /** Leave what showed the work: its page or its window. */
  onDeleted?: (() => unknown) | undefined;
}) {
  const me = useMe().data;
  const client = useQueryClient();
  const [asking, setAsking] = useState(false);
  // Lists of works are many: shelves, feeds, the catalogue. All of them are asked again, and bring the
  // reader's marks with them: asked for card by card as well, those were dozens of requests at once.
  const allButMarks = () =>
    client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'work-marks' });
  const remove = useMutation({
    mutationFn: () =>
      unwrap(
        api.DELETE('/api/v1/manage/works/{work_id}', { params: { path: { work_id: work.id } } }),
      ),
    onSuccess: async () => {
      await onDeleted?.();
      client.removeQueries({ queryKey: ['work', work.slug] });
      await allButMarks();
    },
    onError: (error) => {
      void showMessage({ title: 'Твір не видалено', message: error.message });
    },
  });
  const pin = useMutation({
    mutationFn: () => {
      const params = { path: { work_id: work.id } };
      return unwrap(
        work.pinned
          ? api.DELETE('/api/v1/manage/works/{work_id}/pin', { params })
          : api.PUT('/api/v1/manage/works/{work_id}/pin', { params }),
      );
    },
    onSuccess: () => allButMarks(),
    onError: (error) => {
      void showMessage({
        title: work.pinned ? 'Твір не відкріплено' : 'Твір не закріплено',
        message: error.message,
      });
    },
  });
  if (me?.slug !== work.author.slug) return null;

  return (
    <>
      <DotsMenu
        label={`Дії з твоїм твором «${work.title}»`}
        title="Редагувати, закріпити, видалити, вподобання"
        className={className}
        disabled={remove.isPending || pin.isPending}
      >
        <Link to={`/author/works/${work.id}`}>
          <PenLine aria-hidden="true" size={17} /> Редагувати
        </Link>
        {work.format === 'book' ? (
          <Link to={`/author/works/${work.id}/chapters`}>
            <BookMarked aria-hidden="true" size={17} /> Розділи
          </Link>
        ) : null}
        <button
          type="button"
          onClick={() => {
            setAsking(true);
          }}
        >
          <Heart aria-hidden="true" size={17} /> Хто вподобав
        </button>
        <button
          type="button"
          onClick={() => {
            pin.mutate();
          }}
        >
          {work.pinned ? (
            <PinOff aria-hidden="true" size={17} />
          ) : (
            <Pin aria-hidden="true" size={17} />
          )}{' '}
          {work.pinned ? 'Відкріпити' : 'Закріпити'}
        </button>
        <button
          type="button"
          className="is-danger"
          onClick={() => {
            void askConfirm({
              title: `Видалити «${work.title}»?`,
              message: 'Твір зникне назавжди разом із вподобаннями та коментарями.',
              confirmLabel: 'Видалити',
              danger: true,
            }).then((yes) => {
              if (yes) remove.mutate();
            });
          }}
        >
          <Trash2 aria-hidden="true" size={17} /> Видалити
        </button>
      </DotsMenu>
      {asking ? (
        <Likers
          of={{ work: work.slug }}
          onClose={() => {
            setAsking(false);
          }}
        />
      ) : null}
    </>
  );
}
