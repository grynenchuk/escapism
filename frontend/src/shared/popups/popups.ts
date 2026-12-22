/*
 * The product's own pop-up windows, in place of window.confirm, alert and prompt. Each call returns a
 * promise; <PopupHost /> shows one window at a time and the others wait their turn. A plain store, so
 * it can be called from any handler or effect without a hook.
 */

interface Common {
  title: string;
  message?: string;
  confirmLabel?: string;
  /** Aborting takes the window away and answers as if it had been dismissed. */
  signal?: AbortSignal;
}

export interface ConfirmOptions extends Common {
  cancelLabel?: string;
  /** For what cannot be undone: a warning mark, and the focus starts on the safe answer. */
  danger?: boolean;
}

export type MessageOptions = Common;

export interface TextOptions extends Common {
  cancelLabel?: string;
  label: string;
  initial?: string;
  placeholder?: string;
  maxLength?: number;
  /** Refuses an empty answer. */
  required?: boolean;
}

export type Popup = { id: number } & (
  | ({ kind: 'confirm' } & ConfirmOptions)
  | ({ kind: 'message' } & MessageOptions)
  | ({ kind: 'text' } & TextOptions)
);

/** What the person answered; null when they dismissed the window. */
export type Answer = string | null;

interface Entry {
  popup: Popup;
  done: (answer: Answer) => void;
}

interface State {
  /** The window on screen. It stays here after closing so it can leave with its words still on it. */
  popup: Popup | null;
  open: boolean;
}

let state: State = { popup: null, open: false };
let queue: Entry[] = [];
let lastId = 0;
/** Where the focus was before the first window of a queue opened. */
let opener: HTMLElement | null = null;
const listeners = new Set<() => void>();

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const snapshot = () => state;

function publish() {
  const next = queue[0]?.popup;
  state = next ? { popup: next, open: true } : { popup: state.popup, open: false };
  listeners.forEach((listener) => {
    listener();
  });
}

/** Set by the host: closes the dialog at once, so the focus can go back before the caller goes on. */
let closeWindow: () => void = () => undefined;
export function onEmpty(close: () => void) {
  closeWindow = close;
}

export function answer(id: number, value: Answer) {
  const entry = queue.find((item) => item.popup.id === id);
  if (!entry) return;
  queue = queue.filter((item) => item !== entry);
  if (!queue.length) {
    closeWindow();
    if (opener?.isConnected) opener.focus();
    opener = null;
  }
  publish();
  entry.done(value);
}

/** Dismisses everything: the page that asked is gone. */
export function dismissAll() {
  const gone = queue;
  if (!gone.length) return;
  queue = [];
  closeWindow();
  opener = null;
  publish();
  gone.forEach((entry) => {
    entry.done(null);
  });
}

/** Forgets the last window altogether, when the host leaves. */
export function reset() {
  dismissAll();
  state = { popup: null, open: false };
}

type New = Popup extends infer P ? (P extends Popup ? Omit<P, 'id'> : never) : never;

function ask(popup: New): Promise<Answer> {
  return new Promise((resolve) => {
    const { signal } = popup;
    if (signal?.aborted) {
      resolve(null);
      return;
    }
    const id = ++lastId;
    const abort = () => {
      answer(id, null);
    };
    if (!queue.length) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    queue = [
      ...queue,
      {
        popup: { ...popup, id },
        done: (value) => {
          signal?.removeEventListener('abort', abort);
          resolve(value);
        },
      },
    ];
    signal?.addEventListener('abort', abort);
    publish();
  });
}

/** A yes-or-no question. False when refused or dismissed. */
export async function askConfirm(options: ConfirmOptions): Promise<boolean> {
  return (await ask({ ...options, kind: 'confirm' })) !== null;
}

/** Something to read and close. */
export async function showMessage(options: MessageOptions): Promise<void> {
  await ask({ ...options, kind: 'message' });
}

/** A line of text. Null when dismissed. */
export function askText(options: TextOptions): Promise<string | null> {
  return ask({ ...options, kind: 'text' });
}
