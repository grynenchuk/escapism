import { useSyncExternalStore } from 'react';

/*
 * The common chat: one room for everyone, split into a few themed channels. The API has no chat yet, so
 * the room starts with sample messages and what the person writes is kept on this device (and shared
 * between open tabs). When the backend serves messages, only this file changes: the page reads
 * `useChat()` and calls `send()` / `react()`.
 */

export type ChannelId = 'general' | 'reading' | 'writing' | 'offtop';

export interface Channel {
  id: ChannelId;
  name: string;
  about: string;
}

export const CHANNELS: [Channel, ...Channel[]] = [
  {
    id: 'general',
    name: 'Загальний',
    about: 'Вітаємось і говоримо про все літературне',
  },
  { id: 'reading', name: 'Що читаю', about: 'Враження, поради, списки на вечір' },
  { id: 'writing', name: 'Пишу', about: 'Чернетки, блоки, майстерня й підтримка' },
  { id: 'offtop', name: 'Офтоп', about: 'Котики, кава й усе інше' },
];

export const REACTIONS = [
  'like',
  'fire',
  'laugh',
  'bravo',
  'book',
  'dandelion',
  'candle',
  'moon',
  'ripple',
  'feather',
  'jester',
  'cup',
  'leaf',
  'lighthouse',
  'hourglass',
  'comet',
  'mask',
  'plane',
  'key',
  'sprout',
  'umbrella',
] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface Message {
  id: string;
  channel: ChannelId;
  who: string;
  text: string;
  /** Milliseconds since epoch. */
  at: number;
  mine?: boolean;
  reply?: { who: string; text: string };
  reactions?: Partial<Record<string, string[]>>;
}

const MIN = 60_000;
const now = Date.now();

const SAMPLE: Message[] = [
  {
    id: 's1',
    channel: 'general',
    who: 'Ірина Сад',
    text: 'Доброго ранку, книголюби Як настрій?',
    at: now - 190 * MIN,
    reactions: { like: ['Тарас Бук', 'Марта Вітер'] },
  },
  {
    id: 's2',
    channel: 'general',
    who: 'Тарас Бук',
    text: 'Сонний, але з книжкою в руках — тож гарний',
    at: now - 185 * MIN,
  },
  {
    id: 's3',
    channel: 'general',
    who: 'Марта Вітер',
    text: 'Хтось уже бачив нову добірку в каталозі? Там є дуже атмосферна мала проза.',
    at: now - 64 * MIN,
    reactions: { bravo: ['Остап Лист'] },
  },
  {
    id: 's4',
    channel: 'general',
    who: 'Остап Лист',
    text: 'Так! «Між рядками тиші» — прочитав за один вечір.',
    at: now - 58 * MIN,
    reply: { who: 'Марта Вітер', text: 'Хтось уже бачив нову добірку в каталозі?' },
  },
  {
    id: 's5',
    channel: 'general',
    who: 'Соломія Ліс',
    text: 'Нагадую: у четвер о 19:00 онлайн-читання в Клубі верлібру',
    at: now - 21 * MIN,
    reactions: { fire: ['Ірина Сад', 'Тарас Бук', 'Марта Вітер'] },
  },
  {
    id: 'r1',
    channel: 'reading',
    who: 'Марта Вітер',
    text: 'Перечитую Коцюбинського — «Intermezzo» взимку звучить зовсім інакше.',
    at: now - 300 * MIN,
  },
  {
    id: 'r2',
    channel: 'reading',
    who: 'Ірина Сад',
    text: 'Порадьте щось коротке й тепле на вечір?',
    at: now - 40 * MIN,
  },
  {
    id: 'r3',
    channel: 'reading',
    who: 'Тарас Бук',
    text: 'Свайпни в «Відкриттях» — я так собі три оповідання знайшов',
    at: now - 35 * MIN,
    reactions: { book: ['Ірина Сад'] },
  },
  {
    id: 'w1',
    channel: 'writing',
    who: 'Остап Лист',
    text: 'Третій розділ не йде. Як ви виходите з блоку?',
    at: now - 150 * MIN,
  },
  {
    id: 'w2',
    channel: 'writing',
    who: 'Соломія Ліс',
    text: 'Пишу сцену з кінця. Або міняю місце — кав’ярня рятує.',
    at: now - 140 * MIN,
    reactions: { like: ['Остап Лист'] },
  },
  {
    id: 'o1',
    channel: 'offtop',
    who: 'Тарас Бук',
    text: 'Мій кіт сьогодні спав на рукописі. Вважаю це рецензією.',
    at: now - 90 * MIN,
    reactions: { laugh: ['Марта Вітер', 'Ірина Сад', 'Остап Лист'] },
  },
];

/** People who are “here”: the sample voices, so the room never looks empty. */
export const ONLINE = ['Ірина Сад', 'Тарас Бук', 'Марта Вітер', 'Остап Лист', 'Соломія Ліс'];

/* ---- Store: sample + this device's messages and reactions, kept in sync between tabs ---- */

const KEY = 'escapism.chat';

interface Saved {
  mine: Message[];
  /** Reactions the person toggled: `${messageId}|${emoji}` → on. */
  reacted: Record<string, boolean>;
  /** Last time each channel was opened. */
  seen: Partial<Record<ChannelId, number>>;
}

const EMPTY: Saved = { mine: [], reacted: {}, seen: {} };

function load(): Saved {
  try {
    return { ...EMPTY, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>) };
  } catch {
    return EMPTY;
  }
}

let snapshot: Saved = typeof localStorage === 'undefined' ? EMPTY : load();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => {
    listener();
  });
}

function write(next: Saved) {
  snapshot = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  emit();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY) return;
    snapshot = load();
    emit();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function send(channel: ChannelId, who: string, text: string, reply?: Message) {
  const clean = text.trim().slice(0, 2000);
  if (!clean) return;
  const message: Message = {
    id: `m${String(Date.now())}${Math.random().toString(36).slice(2, 6)}`,
    channel,
    who,
    text: clean,
    at: Date.now(),
    mine: true,
    ...(reply ? { reply: { who: reply.who, text: reply.text.slice(0, 120) } } : {}),
  };
  write({ ...snapshot, mine: [...snapshot.mine, message].slice(-300) });
}

export function remove(id: string) {
  write({ ...snapshot, mine: snapshot.mine.filter((message) => message.id !== id) });
}

export function edit(id: string, text: string) {
  const clean = text.trim().slice(0, 2000);
  if (clean)
    write({
      ...snapshot,
      mine: snapshot.mine.map((message) =>
        message.id === id ? { ...message, text: clean } : message,
      ),
    });
}

export function react(id: string, emoji: string) {
  const key = `${id}|${emoji}`;
  const reacted = Object.fromEntries(
    Object.entries(snapshot.reacted).filter(([existing]) => existing !== key),
  );
  if (!snapshot.reacted[key]) reacted[key] = true;
  write({ ...snapshot, reacted });
}

export function markSeen(channel: ChannelId) {
  write({ ...snapshot, seen: { ...snapshot.seen, [channel]: Date.now() } });
}

/** Everything the chat page and the home widget need, from one store. */
export function useChat(me: string) {
  const saved = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
  const all = [...SAMPLE, ...saved.mine]
    .map((message) => {
      const reactions: Record<string, string[]> = {};
      for (const emoji of REACTIONS) {
        const people = (message.reactions?.[emoji] ?? []).filter((who) => who !== me);
        if (saved.reacted[`${message.id}|${emoji}`]) people.push(me);
        if (people.length) reactions[emoji] = people;
      }
      return { ...message, reactions };
    })
    .sort((a, b) => a.at - b.at);
  const inChannel = (channel: ChannelId) => all.filter((message) => message.channel === channel);
  const unread = (channel: ChannelId) => {
    const since = saved.seen[channel] ?? 0;
    return inChannel(channel).filter((message) => !message.mine && message.at > since).length;
  };
  return { all, inChannel, unread };
}

export function clock(at: number): string {
  return new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' }).format(at);
}

export function dayLabel(at: number): string {
  const day = new Date(at).toDateString();
  if (day === new Date().toDateString()) return 'Сьогодні';
  if (day === new Date(Date.now() - 86_400_000).toDateString()) return 'Вчора';
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' }).format(at);
}
