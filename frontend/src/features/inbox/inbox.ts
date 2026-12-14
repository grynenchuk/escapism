import { useSyncExternalStore } from 'react';

/*
 * Sample notifications and chats, until the API serves real ones. What the person has read is kept on
 * this device, so badges, popups and pages agree with each other and a click really clears a dot.
 */

export type NoteKind = 'like' | 'comment' | 'follow' | 'mention' | 'work' | 'community' | 'system';

export interface Note {
  id: string;
  kind: NoteKind;
  who: string;
  text: string;
  target?: string;
  to: string;
  /** Minutes ago. */
  ago: number;
}

export interface Chat {
  id: string;
  name: string;
  group?: boolean;
  members?: number;
  last: string;
  ago: number;
  unread: number;
  messages: { mine?: boolean; who?: string; text: string; time: string }[];
}

export const NOTES: Note[] = [
  {
    id: 'n1',
    kind: 'like',
    who: 'Марта Вітер',
    text: 'вподобала твій допис',
    target: '«Вечірній трамвай»',
    to: '/author',
    ago: 4,
  },
  {
    id: 'n2',
    kind: 'comment',
    who: 'Остап Лист',
    text: 'прокоментував розділ',
    target: '«Море»',
    to: '/author',
    ago: 38,
  },
  {
    id: 'n3',
    kind: 'community',
    who: 'Літературна кав’ярня',
    text: 'нова тема в спільноті:',
    target: '«Що читаємо взимку?»',
    to: '/community',
    ago: 95,
  },
  {
    id: 'n4',
    kind: 'follow',
    who: 'Ірина Сад',
    text: 'підписалася на тебе',
    to: '/community',
    ago: 180,
  },
  {
    id: 'n5',
    kind: 'mention',
    who: 'Тарас Бук',
    text: 'згадав тебе в обговоренні',
    target: '«Сучасна поезія»',
    to: '/community',
    ago: 60 * 20,
  },
  {
    id: 'n6',
    kind: 'work',
    who: 'Марія Савка',
    text: 'опублікувала новий твір',
    target: '«Між рядками тиші»',
    to: '/read',
    ago: 60 * 26,
  },
  {
    id: 'n7',
    kind: 'community',
    who: 'Клуб верлібру',
    text: 'запрошує на зустріч',
    target: 'у четвер о 19:00',
    to: '/community',
    ago: 60 * 50,
  },
  {
    id: 'n8',
    kind: 'system',
    who: 'Escapism',
    text: 'Ласкаво просимо до нового Escapism! Твій профіль готовий.',
    to: '/account',
    ago: 60 * 24 * 4,
  },
];

export const CHATS: Chat[] = [
  {
    id: 'cafe',
    name: 'Літературна кав’ярня',
    group: true,
    members: 128,
    last: 'Хто вже прочитав нову добірку?',
    ago: 12,
    unread: 5,
    messages: [
      { who: 'Ірина Сад', text: 'Доброго ранку, книголюби ☕', time: '09:12' },
      { who: 'Тарас Бук', text: 'Сьогодні дочитав «Між рядками тиші». Раджу!', time: '10:40' },
      { mine: true, text: 'Теж у списку, візьмуся ввечері', time: '11:05' },
      { who: 'Марта Вітер', text: 'Хто вже прочитав нову добірку?', time: '12:40' },
    ],
  },
  {
    id: 'marta',
    name: 'Марта Вітер',
    last: 'Дякую за відгук на розділ!',
    ago: 55,
    unread: 2,
    messages: [
      {
        mine: true,
        text: 'Прочитала твій третій розділ. Сцена на вокзалі — неймовірна',
        time: '10:20',
      },
      { text: 'Ой, як приємно! Я її переписувала разів п’ять 😅', time: '10:58' },
      { text: 'Дякую за відгук на розділ!', time: '11:02' },
    ],
  },
  {
    id: 'editorial',
    name: 'Редакція Escapism',
    last: 'Твій твір прийнято до розгляду ✨',
    ago: 60 * 22,
    unread: 0,
    messages: [
      { text: 'Твій твір прийнято до розгляду ✨ Відповімо протягом тижня.', time: 'вчора' },
    ],
  },
  {
    id: 'ostap',
    name: 'Остап Лист',
    last: 'Надішлю чернетку ввечері',
    ago: 60 * 24 * 3,
    unread: 0,
    messages: [
      { mine: true, text: 'Як там твоя повість?', time: 'пн' },
      { text: 'Надішлю чернетку ввечері', time: 'пн' },
    ],
  },
];

export function ago(minutes: number): string {
  if (minutes < 60) return `${String(minutes)} хв`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${String(hours)} год`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'вчора' : `${String(days)} дн`;
}

/* ---- Read state, shared by every component through one tiny store ---- */

const KEY = 'escapism.inbox-read';
const listeners = new Set<() => void>();

function load(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

let snapshot = typeof localStorage === 'undefined' ? [] : load();

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY) return;
    snapshot = load();
    listeners.forEach((listener) => {
      listener();
    });
  });
}

function write(next: string[]) {
  snapshot = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((listener) => {
    listener();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function markRead(...ids: string[]) {
  const next = new Set(snapshot);
  ids.forEach((id) => next.add(id));
  if (next.size !== snapshot.length) write([...next]);
}

export function markUnread(id: string) {
  write(snapshot.filter((value) => value !== id));
}

/** Read ids: notes by their id, chats as `chat:<id>`. */
export function useInbox() {
  const read = new Set(
    useSyncExternalStore(
      subscribe,
      () => snapshot,
      () => snapshot,
    ),
  );
  const isNoteRead = (note: Note) => read.has(note.id);
  const chatUnread = (chat: Chat) => (read.has(`chat:${chat.id}`) ? 0 : chat.unread);
  return {
    isNoteRead,
    chatUnread,
    unreadNotes: NOTES.filter((note) => !read.has(note.id)).length,
    unreadChats: CHATS.reduce((sum, chat) => sum + chatUnread(chat), 0),
  };
}
