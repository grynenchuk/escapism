import { Flag } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';
import { SystemPanel } from '@/features/shell/SystemPanel';
import { Button } from '@/shared/components/Button';

import { ComplaintForm, type ComplaintTarget } from './ComplaintForm';

/** «Поскаржитись» on a post, a work or a profile. A visitor is asked to sign in first. */
export function ReportButton({
  targetType,
  target,
  label = 'Поскаржитись',
  className,
  children,
}: {
  targetType: Exclude<ComplaintTarget, 'general'>;
  /** A post's id, or the slug of a work or a profile. */
  target: string;
  label?: string;
  className?: string;
  children?: ReactNode;
}) {
  const me = useMe().data;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  // The window is built on first use: a feed has many of these buttons.
  const [used, setUsed] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        onClick={() => {
          if (!me) {
            void navigate(`/sign-in?${new URLSearchParams({ next: pathname }).toString()}`);
            return;
          }
          setUsed(true);
          setOpen(true);
        }}
      >
        {children ?? <Flag aria-hidden="true" size={17} />}
      </button>
      {used
        ? createPortal(
            // React's events travel up through a portal: a press inside must not open the post under it.
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
            <div
              onClick={(event) => {
                event.stopPropagation();
              }}
            >
              <SystemPanel open={open} onClose={close} title="Поскаржитись">
                {open ? (
                  <ComplaintForm
                    targetType={targetType}
                    target={target}
                    again={() => (
                      <Button look="secondary" onClick={close}>
                        Закрити
                      </Button>
                    )}
                  />
                ) : null}
              </SystemPanel>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
