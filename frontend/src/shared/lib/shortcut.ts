/**
 * Whether this is Ctrl/⌘ + the given Latin letter. On a Cyrillic layout the key reports «і» where S is,
 * so for a non-Latin character the physical key decides; Latin layouts keep their own letters.
 */
export function isShortcut(
  event: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'key' | 'code'>,
  letter: string,
): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;
  return /^[a-z]$/i.test(event.key)
    ? event.key.toLowerCase() === letter
    : event.code === `Key${letter.toUpperCase()}`;
}
