import './stories.css';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Send, X } from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';
import { useIsPremium } from '@/features/premium/api';
import { hue } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { coverImage } from '@/shared/lib/coverImage';

type Work = Pick<components['schemas']['WorkCard'], 'slug' | 'title' | 'author' | 'cover_url'>;

/** "В історію" on a work: the work is already chosen, so only a caption is asked, right here. */
export function ShareToStory({
  work,
  className,
  label,
  children,
}: {
  work: Work;
  className?: string | undefined;
  label?: string | undefined;
  children: ReactNode;
}) {
  const me = useMe().data;
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={label}
        onClick={() => {
          if (me === null) {
            const next = `${location.pathname}${location.search}`;
            void navigate(`/sign-in?${new URLSearchParams({ next }).toString()}`);
          } else setOpen(true);
        }}
      >
        {children}
      </button>
      {open
        ? createPortal(
            <ShareSheet
              work={work}
              onClose={() => {
                setOpen(false);
              }}
            />,
            document.body,
          )
        : null}
    </>
  );
}

function ShareSheet({ work, onClose }: { work: Work; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const premium = useIsPremium();
  const client = useQueryClient();
  const [caption, setCaption] = useState('');
  const share = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/stories', {
          body: { work_slug: work.slug, caption, background: 'plum' },
        }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['stories'] }),
  });
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="st-sheet" aria-label="Додати в історію" onClose={onClose}>
      <header>
        <h2>{share.isSuccess ? 'Уже в історії' : 'Додати в історію'}</h2>
        <button type="button" aria-label="Закрити" onClick={onClose}>
          <X aria-hidden="true" size={18} />
        </button>
      </header>
      {share.isSuccess ? (
        <div className="st-done" role="status">
          <Check aria-hidden="true" size={32} />
          <p>Це твоя особиста історія: її видно {premium ? '48 годин' : '24 години'}.</p>
          <Link to="/community" className="st-primary">
            Переглянути
          </Link>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            share.mutate();
          }}
        >
          <div
            className={`st-preview ${work.cover_url ? 'has-picture' : ''}`}
            style={{ '--h': hue(work.title), ...coverImage(work.cover_url) } as CSSProperties}
          >
            <p>
              <strong>{work.title}</strong>
              <small>{work.author.alias}</small>
            </p>
          </div>
          <input
            aria-label="Твій підпис"
            placeholder="Додай підпис…"
            value={caption}
            maxLength={240}
            onChange={(event) => {
              setCaption(event.target.value);
            }}
          />
          {share.isError ? (
            <p className="st-error" role="alert">
              {share.error.message}
            </p>
          ) : null}
          <button type="submit" className="st-primary" disabled={share.isPending}>
            <Send aria-hidden="true" size={16} />
            {share.isPending ? 'Додаємо…' : 'Поділитися'}
          </button>
        </form>
      )}
    </dialog>
  );
}
