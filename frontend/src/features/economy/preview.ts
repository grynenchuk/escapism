import { useSyncExternalStore } from 'react';

import type { Category, Design } from './api';

/*
 * Trying things on before keeping them. What is tried on lives only in memory, on top of what the
 * person really wears: null means "shown without it".
 */

export type Preview = Partial<Record<Category, Design | null>>;

let preview: Preview = {};
const listeners = new Set<() => void>();

function publish(next: Preview): void {
  preview = next;
  listeners.forEach((listener) => {
    listener();
  });
}

export function tryOn(category: Category, design: Design | null): void {
  publish({ ...preview, [category]: design });
}

export function stopTrying(): void {
  publish({});
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePreview(): Preview {
  return useSyncExternalStore(subscribe, () => preview);
}

/** What is on screen: the worn appearance with whatever is being tried on laid over it. */
export function overlay(worn: Record<string, string>, tried: Preview): Record<string, string> {
  const merged = new Map(Object.entries(worn));
  for (const [category, design] of Object.entries(tried)) {
    if (design) merged.set(category, design.slug);
    else merged.delete(category);
  }
  return Object.fromEntries(merged);
}
