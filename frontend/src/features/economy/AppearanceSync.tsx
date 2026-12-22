import { useEffect, useState } from 'react';

import { useMe } from '@/features/auth/session';
import { THEME_CHANGED } from '@/shared/theme/theme';

import { useDesigns } from './api';
import { applyLook, type Look, rememberLook } from './look';
import { applyPaper, type PaperValue } from './paper';
import { usePreview } from './preview';

const SLOTS = ['theme', 'accent', 'font', 'style', 'background'] as const;

/** Keeps the page dressed in what the signed-in person wears, or is trying on. Renders nothing. */
export function AppearanceSync() {
  const me = useMe().data;
  const designs = useDesigns();
  const preview = usePreview();
  const [themeSwitched, setThemeSwitched] = useState(0);

  useEffect(() => {
    const changed = () => {
      setThemeSwitched((value) => value + 1);
    };
    window.addEventListener(THEME_CHANGED, changed);
    return () => {
      window.removeEventListener(THEME_CHANGED, changed);
    };
  }, []);

  useEffect(() => {
    // Until both are known, what public/theme.js restored stays on screen.
    if (me === undefined || (me && !designs)) return;
    const worn: Look = {};
    const shown: Look = {};
    for (const slot of SLOTS) {
      const slug = me?.appearance[slot];
      worn[slot] = slug ? designs?.get(slug) : undefined;
      const tried = preview[slot];
      shown[slot] = tried === undefined ? worn[slot] : (tried ?? undefined);
    }
    const tried = preview.paper;
    const slug = me?.appearance['paper'];
    const paper = tried === undefined ? (slug ? designs?.get(slug) : undefined) : tried;
    applyPaper(paper?.value as PaperValue | undefined);
    rememberLook(worn);
    applyLook(shown);
  }, [me, designs, preview, themeSwitched]);

  return null;
}
