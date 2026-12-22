import type { Sheet } from './api';

/** The sheets a text can be written on. Each has its own light, paper and small drawing (writing.css, Scene.tsx). */
export const MOODS = [
  { id: 'rain', name: 'Дощ', opening: 'Дощ уже скінчився, а дахи ще говорять…' },
  { id: 'letter', name: 'Лист', opening: 'Пишу тобі, хоч і знаю: не надішлю…' },
  { id: 'silence', name: 'Тиша', opening: 'Послухай, як тихо між двома словами…' },
  { id: 'train', name: 'Потяг', opening: 'За вікном пропливають чужі вогні…' },
  { id: 'herbarium', name: 'Гербарій', opening: 'Між сторінками досі лежить те літо…' },
] as const satisfies { id: Sheet; name: string; opening: string }[];

export type MoodId = Sheet;

// The themes come from the server (rules.py, TOPICS). One it adds later simply gets the first sheet.
const BY_TOPIC: Record<string, MoodId> = {
  'Місто після дощу': 'rain',
  'Лист, який так і не надіслали': 'letter',
  'Тиша між словами': 'silence',
  'Дорога додому': 'train',
  'Зустріч, що змінила все': 'herbarium',
  'Місто, яке зберігає таємницю': 'rain',
  'Лист із минулого': 'letter',
  'Несподіване повернення': 'train',
};

export function moodOf(topic: string): MoodId {
  return BY_TOPIC[topic] ?? 'rain';
}
