import { type ReactNode, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';

import { type SharedWork, SharePost } from './SharePost';

/** The paper plane of a work: into a chat, one's own story or a community. */
export function ShareWork({
  work,
  className,
  label,
  children,
}: {
  work: SharedWork;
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
            <SharePost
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
