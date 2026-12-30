import './message-item.css';

import {
  Copy,
  EyeOff,
  Heart,
  type LucideIcon,
  MoreHorizontal,
  Pencil,
  Reply,
  Trash2,
} from 'lucide-react';
import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { type ReactionKind, REACTIONS } from './reactions';
import { useCanPick } from '@/features/reactions/owned';
import { isOutgoing } from '@/shared/api/outgoing';
import { plain } from '@/shared/lib/rich';

/*
 * Everything that can be done to one message, the same in every chat:
 *  - mouse: a small toolbar on hover, the full menu on right click;
 *  - touch: a tap (or long press) opens a sheet, a swipe to the right answers;
 *  - keyboard: arrows move between messages, Enter opens the menu, R answers, E edits, Delete removes.
 */

const SWIPE = 56;

interface Menu {
  x: number;
  y: number;
  /** The thread's edges: the window of actions stays inside them, not against the screen. */
  left: number;
  right: number;
  confirm: boolean;
}

/** One more action of the menu, for those who keep order in the chat. */
export interface MessageExtra {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
}

export interface MessageShellProps {
  id: string;
  text: string;
  /** What is copied, when it is not `text` itself. */
  copyText?: string;
  extras?: MessageExtra[] | undefined;
  /** False when `text` only names what the message carries. */
  copyable?: boolean;
  /** Reactions this person has already put. */
  chosen: ReactionKind[];
  canEdit: boolean;
  canDelete: boolean;
  busy?: boolean;
  /** One message in the thread takes part in the Tab order; arrows reach the rest. */
  tabbable: boolean;
  onReact: (kind: ReactionKind) => void;
  onReply: () => void;
  onEdit: () => void;
  /** Removes it for everyone; offered when `canDelete`. */
  onRemove: () => void;
  /** Removes it from one's own view only; open to everyone. */
  onHide: () => void;
  children: ReactNode;
}

function copy(text: string): Promise<boolean> {
  // The clipboard is missing when the site is opened over plain HTTP, say from a phone on the network.
  const clipboard = navigator.clipboard as Clipboard | undefined;
  if (!clipboard) return Promise.resolve(false);
  return clipboard.writeText(text).then(
    () => true,
    () => false,
  );
}

export function MessageShell(props: MessageShellProps) {
  const { id, text, chosen, canEdit, canDelete, busy, tabbable, children } = props;
  const row = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [note, setNote] = useState('');
  const drag = useRef<{ x: number; y: number; dx: number } | null>(null);
  const swiped = useRef(false);

  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => {
      setNote('');
    }, 2000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [note]);

  const openAt = (x: number, y: number, confirm = false) => {
    const thread = row.current?.closest('[data-thread]')?.getBoundingClientRect();
    const left = thread?.left ?? 0;
    const right = thread?.width ? thread.right : window.innerWidth;
    setMenu({ x, y, left, right, confirm });
  };
  const openFrom = (element: Element, confirm = false) => {
    const box = element.getBoundingClientRect();
    openAt(box.left, box.bottom + 4, confirm);
  };
  const close = (restore = true) => {
    setMenu(null);
    if (restore) row.current?.focus({ preventScroll: true });
  };

  const react = (kind: ReactionKind) => {
    props.onReact(kind);
    if (menu) close();
  };
  const reply = () => {
    if (menu) close(false);
    props.onReply();
  };
  const edit = () => {
    if (menu) close(false);
    props.onEdit();
  };

  const onClick = (event: MouseEvent) => {
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    // One click or tap opens the actions, unless words were being selected.
    if ((event.target as Element).closest('button, a') || window.getSelection()?.toString()) return;
    openAt(event.clientX, event.clientY);
  };

  const onContextMenu = (event: MouseEvent) => {
    // A selection or a link keeps the browser's own menu.
    if ((event.target as Element).closest('a') || window.getSelection()?.toString()) return;
    event.preventDefault();
    openAt(event.clientX, event.clientY);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== row.current || event.ctrlKey || event.metaKey || event.altKey) return;
    // `code` is the physical key, so R and E work on the Ukrainian layout too.
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ContextMenu') {
      event.preventDefault();
      openFrom(row.current);
    } else if (event.code === 'KeyR') {
      event.preventDefault();
      reply();
    } else if (event.code === 'KeyE' && canEdit) {
      event.preventDefault();
      edit();
    } else if (event.key === 'Delete') {
      event.preventDefault();
      openFrom(row.current, true);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const thread = row.current.closest('[data-thread]');
      const all = [...(thread?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [])];
      const next = all[all.indexOf(row.current) + (event.key === 'ArrowUp' ? -1 : 1)];
      if (next) {
        event.preventDefault();
        next.focus();
      }
    }
  };

  const slide = (dx: number) => {
    row.current?.style.setProperty('--swipe', `${String(dx)}px`);
    row.current?.toggleAttribute('data-swiping', dx > 0);
  };
  const onPointerDown = (event: PointerEvent) => {
    swiped.current = false;
    if (event.pointerType === 'touch') drag.current = { x: event.clientX, y: event.clientY, dx: 0 };
  };
  const onPointerMove = (event: PointerEvent) => {
    const from = drag.current;
    if (!from) return;
    const dx = event.clientX - from.x;
    if (Math.abs(event.clientY - from.y) > Math.abs(dx)) return;
    from.dx = Math.max(0, Math.min(dx, 80));
    slide(from.dx);
  };
  const onPointerEnd = (event: PointerEvent) => {
    const dx = drag.current?.dx ?? 0;
    drag.current = null;
    slide(0);
    if (dx > 8) swiped.current = true;
    if (dx >= SWIPE && event.type === 'pointerup') props.onReply();
  };

  const liked = chosen.includes('like');

  return (
    <>
      {/* A message takes focus so the keyboard can act on it; its own buttons are inside. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        ref={row}
        className="mx-row"
        data-message-id={id}
        data-menu={menu ? '' : undefined}
        // The server does not know it yet: there is nothing to answer or react to.
        inert={isOutgoing(id)}
        role="group"
        aria-label={`Повідомлення: ${plain(text).slice(0, 80)}`}
        aria-keyshortcuts="Enter R E Delete"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={tabbable ? 0 : -1}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <span className="mx-swipe" aria-hidden="true">
          <Reply size={18} />
        </span>
        {children}
        <div className="mx-tools">
          <button
            type="button"
            aria-label="Вподобати"
            title="Подобається"
            aria-pressed={liked}
            onClick={() => {
              react('like');
            }}
          >
            <Heart aria-hidden="true" size={17} />
          </button>
          <button type="button" aria-label="Відповісти" title="Відповісти (R)" onClick={reply}>
            <Reply aria-hidden="true" size={17} />
          </button>
          <button
            type="button"
            aria-label="Дії з повідомленням"
            title="Інші дії"
            aria-haspopup="dialog"
            aria-expanded={menu !== null}
            onClick={(event) => {
              openFrom(event.currentTarget);
            }}
          >
            <MoreHorizontal aria-hidden="true" size={17} />
          </button>
        </div>
        {note ? (
          <span className="mx-note" role="status">
            {note}
          </span>
        ) : null}
      </div>
      {menu ? (
        <ActionsMenu
          menu={menu}
          text={text}
          copyable={props.copyable ?? true}
          extras={props.extras ?? []}
          onExtra={(extra) => {
            close();
            extra.onSelect();
          }}
          chosen={chosen}
          canEdit={canEdit}
          canDelete={canDelete}
          busy={busy ?? false}
          onClose={close}
          onReact={react}
          onReply={reply}
          onEdit={edit}
          onCopy={() => {
            close();
            void copy(props.copyText ?? text).then((done) => {
              setNote(done ? 'Скопійовано' : 'Не вдалося скопіювати');
            });
          }}
          onAskRemove={() => {
            setMenu({ ...menu, confirm: true });
          }}
          onRemove={() => {
            close();
            props.onRemove();
          }}
          onHide={() => {
            close(false);
            props.onHide();
          }}
        />
      ) : null}
    </>
  );
}

function ActionsMenu({
  menu,
  text,
  copyable,
  extras,
  onExtra,
  chosen,
  canEdit,
  canDelete,
  busy,
  onClose,
  onReact,
  onReply,
  onEdit,
  onCopy,
  onAskRemove,
  onRemove,
  onHide,
}: {
  menu: Menu;
  text: string;
  copyable: boolean;
  extras: MessageExtra[];
  onExtra: (extra: MessageExtra) => void;
  chosen: ReactionKind[];
  canEdit: boolean;
  canDelete: boolean;
  busy: boolean;
  onClose: () => void;
  onReact: (kind: ReactionKind) => void;
  onReply: () => void;
  onEdit: () => void;
  onCopy: () => void;
  onAskRemove: () => void;
  onRemove: () => void;
  onHide: () => void;
}) {
  const canPick = useCanPick(true);
  const box = useRef<HTMLDivElement>(null);

  // Beside the pointer, kept inside the window; on phones the styles make it a bottom sheet instead.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const { offsetWidth: width, offsetHeight: height } = el;
    // Opens towards the middle of the thread: rightwards from the left side, leftwards from the right.
    const onRight = menu.x > (menu.left + menu.right) / 2;
    const wanted = onRight ? menu.x - width : menu.x;
    const x = Math.max(menu.left + 12, Math.min(wanted, menu.right - width - 12));
    const below = menu.y + height <= window.innerHeight - 8;
    const y = below ? menu.y : Math.max(8, menu.y - height);
    el.style.setProperty('--x', `${String(x)}px`);
    el.style.setProperty('--y', `${String(y)}px`);
    el.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
  }, [menu]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    const back = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
    const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
    if (!back && !forward && event.key !== 'Tab') return;
    event.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const step = back || (event.key === 'Tab' && event.shiftKey) ? -1 : 1;
    all[(at + step + all.length) % all.length]?.focus();
  };

  return createPortal(
    <div className="mx-layer">
      <div
        className="mx-backdrop"
        aria-hidden="true"
        onClick={onClose}
        onContextMenu={(event) => {
          event.preventDefault();
          onClose();
        }}
      />
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        ref={box}
        className="mx-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Дії з повідомленням"
        onKeyDown={onKeyDown}
      >
        <p className="mx-preview">{plain(text)}</p>
        {menu.confirm ? (
          <div className="mx-confirm">
            <strong>Видалити повідомлення?</strong>
            <button type="button" className="mx-item" onClick={onHide}>
              <EyeOff aria-hidden="true" size={18} /> Тільки в мене
            </button>
            {canDelete ? (
              <button
                type="button"
                className="mx-item is-danger"
                disabled={busy}
                onClick={onRemove}
              >
                <Trash2 aria-hidden="true" size={18} /> Для всіх
              </button>
            ) : null}
            <button type="button" className="mx-item" data-first onClick={onClose}>
              Залишити
            </button>
          </div>
        ) : (
          <>
            <div className="mx-reactions" role="group" aria-label="Реакції">
              {REACTIONS.filter(({ kind }) => canPick(kind)).map(({ kind, label, Icon }, index) => (
                <button
                  key={kind}
                  type="button"
                  data-kind={kind}
                  data-first={index === 0 ? true : undefined}
                  aria-label={label}
                  title={label}
                  aria-pressed={chosen.includes(kind)}
                  onClick={() => {
                    onReact(kind);
                  }}
                >
                  <Icon aria-hidden="true" size={24} />
                </button>
              ))}
              <a href="/shop#reactions" className="mx-more-reactions">
                Ще ✦
              </a>
            </div>
            <button type="button" className="mx-item" onClick={onReply}>
              <Reply aria-hidden="true" size={18} /> Відповісти <kbd>R</kbd>
            </button>
            {copyable ? (
              <button type="button" className="mx-item" onClick={onCopy}>
                <Copy aria-hidden="true" size={18} /> Копіювати текст
              </button>
            ) : null}
            {canEdit ? (
              <button type="button" className="mx-item" onClick={onEdit}>
                <Pencil aria-hidden="true" size={18} /> Редагувати <kbd>E</kbd>
              </button>
            ) : null}
            {extras.map((extra) => (
              <button
                key={extra.label}
                type="button"
                className="mx-item"
                onClick={() => {
                  onExtra(extra);
                }}
              >
                <extra.icon aria-hidden="true" size={18} /> {extra.label}
              </button>
            ))}
            <button type="button" className="mx-item is-danger" onClick={onAskRemove}>
              <Trash2 aria-hidden="true" size={18} /> Видалити <kbd>Del</kbd>
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
