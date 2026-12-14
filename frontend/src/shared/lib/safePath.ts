/**
 * `value` if it is a path on this site, otherwise `fallback`. Used for "send me back where I was", which comes
 * from the address bar. The same rule as `safe_next` in the backend.
 */
export function safePath(value: string | null | undefined, fallback: string): string {
  if (value?.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) return value;
  return fallback;
}
