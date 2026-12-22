import { useSyncExternalStore } from 'react';

import type { Category, Design } from './api';

/*
 * Trying things on before keeping them. What is tried on lives only in memory, on top of what the
 * person really wears: null means "shown without it".
 */

export type Preview = Partial<Record<Category, Design | null>>;

const NOTHING: Preview = {};
let preview: Preview = NOTHING;
let peeking = false;
const listeners = new Set<() => void>();

function publish(next: Preview): void {
  preview = next;
  peeking = false;
  tell();
}

function tell(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

export function tryOn(category: Category, design: Design | null): void {
  publish({ ...preview, [category]: design });
}

/** Tries on a whole set at once, in place of whatever was tried on before. */
export function tryOutfit(set: Preview): void {
  publish(set);
}

export function stopTrying(): void {
  publish(NOTHING);
}

/** Shows the page as it is without what is tried on, to compare. Nothing tried on is lost. */
export function peek(on: boolean): void {
  peeking = on && preview !== NOTHING;
  tell();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** What is tried on and shown right now. */
export function usePreview(): Preview {
  return useSyncExternalStore(subscribe, () => (peeking ? NOTHING : preview));
}

/** What is tried on, also while the page is shown without it. */
export function useTried(): Preview {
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
