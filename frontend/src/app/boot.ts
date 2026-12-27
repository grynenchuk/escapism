import { useEffect, useLayoutEffect } from 'react';

import { useMe } from '@/features/auth/session';

/*
 * The first picture of the site is the finished one. public/theme.js marks the page as `data-booting`,
 * which hides #root (styles/boot.css): first the text the server wrote for crawlers, then whatever is
 * drawn before it is known who is here. The mark is taken off once, when the right frame is in place.
 */

const KEY = 'escapism-signed-in';

function wasSignedIn(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

function remember(signedIn: boolean): void {
  try {
    if (signedIn) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked: the visitor's frame is shown until the session is known.
  }
}

/**
 * True while someone who was signed in on this device is still being recognised: the visitor's frame
 * would only flash before their own. Visitors never wait for this answer.
 */
export function useRecognising(): boolean {
  const { data, isPending } = useMe();
  useEffect(() => {
    if (data !== undefined) remember(data !== null);
  }, [data]);
  return isPending && wasSignedIn();
}

/** Uncovers the page, before the browser paints, as soon as `ready`. */
export function useUncover(ready: boolean): void {
  useLayoutEffect(() => {
    if (ready) delete document.documentElement.dataset['booting'];
  }, [ready]);
}
