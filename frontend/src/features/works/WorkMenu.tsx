import './work-menu.css';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookMarked, Heart, MoreHorizontal, PenLine, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import { askConfirm, showMessage } from '@/shared/popups/popups';

import { Likers } from './Likers';

interface Work {
  id: string;
  slug: string;
  title: string;
  format: string;
  author: { slug: string };
}

/**
 * The three dots on one's own work: edit it or delete it, wherever it is met. Nobody else sees them.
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
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);
  const remove = useMutation({
    mutationFn: () =>
      unwrap(
        api.DELETE('/api/v1/manage/works/{work_id}', { params: { path: { work_id: work.id } } }),
      ),
    onSuccess: async () => {
      await onDeleted?.();
      client.removeQueries({ queryKey: ['work', work.slug] });
      // Lists of works are many: shelves, feeds, the catalogue. All of them are asked again.
      await client.invalidateQueries();
    },
    onError: (error) => {
      void showMessage({ title: 'Твір не видалено', message: error.message });
    },
  });
  if (me?.slug !== work.author.slug) return null;

  /** Under the button, or over it where the screen ends; never past its edges. */
  const place = () => {
    const box = button.current?.getBoundingClientRect();
    const list = menu.current;
    if (!box || !list) return;
    const { offsetWidth: width, offsetHeight: height } = list;
    const below = box.bottom + 4;
    const top = below + height > window.innerHeight - 8 ? box.top - height - 4 : below;
    list.style.top = `${String(Math.max(8, top))}px`;
    list.style.left = `${String(Math.max(8, Math.min(box.right, window.innerWidth - 8) - width))}px`;
  };
  const close = () => {
    menu.current?.hidePopover();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`work-menu-dots ${className}`}
        popoverTarget={id}
        aria-label={`Дії з твоїм твором «${work.title}»`}
        title="Редагувати, видалити, вподобання"
        disabled={remove.isPending}
      >
        <MoreHorizontal aria-hidden="true" size={20} />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="work-menu"
        onToggle={(event) => {
          if (event.newState !== 'open') return;
          place();
          // It would stay in place while the card goes away under it.
          window.addEventListener('scroll', close, { capture: true, passive: true, once: true });
        }}
      >
        <Link to={`/author/works/${work.id}`} onClick={close}>
          <PenLine aria-hidden="true" size={17} /> Редагувати
        </Link>
        {work.format === 'book' ? (
          <Link to={`/author/works/${work.id}/chapters`} onClick={close}>
            <BookMarked aria-hidden="true" size={17} /> Розділи
          </Link>
        ) : null}
        <button
          type="button"
          onClick={() => {
            close();
            setAsking(true);
          }}
        >
          <Heart aria-hidden="true" size={17} /> Хто вподобав
        </button>
        <button
          type="button"
          className="is-danger"
          onClick={() => {
            close();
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
      </div>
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
