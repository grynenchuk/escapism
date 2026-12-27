/** The friend's code from the link, kept while this tab is open: people look around before signing up. */
const KEY = 'esc-invite';

export function inviteFrom(params: URLSearchParams): string | null {
  const fresh = params.get('invite')?.slice(0, 16);
  try {
    if (fresh) sessionStorage.setItem(KEY, fresh);
    return fresh ?? sessionStorage.getItem(KEY);
  } catch {
    // Storage may be switched off; the link itself still works.
    return fresh ?? null;
  }
}

export function forgetInvite(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
