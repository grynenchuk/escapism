import { useState } from 'react';

/** A folder of chats, as in Telegram: a name and the chats a person put into it. */
export interface Folder {
  id: string;
  name: string;
  /** `p:<conversation id>` or `c:<community address>`. */
  chats: string[];
}

export const MOST_FOLDERS = 10;
export const NAME_LENGTH = 24;

const isFolder = (value: unknown): value is Folder => {
  const folder = value as Partial<Folder> | null;
  return (
    typeof folder?.id === 'string' &&
    typeof folder.name === 'string' &&
    Array.isArray(folder.chats) &&
    folder.chats.every((chat) => typeof chat === 'string')
  );
};

function read(key: string): Folder[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isFolder) : [];
  } catch {
    return [];
  }
}

/** The folders of one account, kept in this browser. */
export function useFolders(account: string): [Folder[], (next: Folder[]) => void] {
  const key = `escapism:chat-folders:${account}`;
  const [kept, setKept] = useState(() => ({ key, folders: read(key) }));
  // Another account signed in: show its folders, not those of the one before.
  const folders = kept.key === key ? kept.folders : read(key);
  return [
    folders,
    (next) => {
      localStorage.setItem(key, JSON.stringify(next));
      setKept({ key, folders: next });
    },
  ];
}
