import './economy.css';

import { useMe } from '@/features/auth/session';
import { Avatar } from '@/features/shell/AppShell';
import { Button } from '@/shared/components/Button';

import { useDesigns } from './api';
import { Bookplate, coverStyle, UserBadge } from './Cosmetics';
import { type PaperValue, sheetStyle } from './paper';
import { overlay, usePreview } from './preview';

/**
 * Everything a person can change, in one place: their profile as others see it, a page as they read it
 * and the sheet they write on. It is made of the site's own parts, so it follows whatever is tried on.
 */
export function Mirror() {
  const me = useMe().data;
  const designs = useDesigns();
  const preview = usePreview();
  if (!me) return null;
  const shown = overlay(me.appearance, preview);
  const design = (slot: string) => {
    const slug = shown[slot];
    return slug ? designs?.get(slug) : undefined;
  };
  const plate = design('bookplate');
  const sheet = design('paper')?.value as PaperValue | undefined;
  return (
    <section className="mirror" aria-label="Дзеркало">
      <article className="mirror-card mirror-me">
        <p className="mirror-note">Так тебе бачать інші</p>
        <span className="mirror-cover" style={coverStyle(design('cover'))} />
        <Avatar name={me.alias} size="lg" appearance={shown} />
        <strong>
          {me.alias}
          <UserBadge appearance={shown} size={18} />
        </strong>
        {plate ? <Bookplate design={plate} name={me.alias} /> : null}
      </article>
      <article className="mirror-card mirror-page">
        <p className="mirror-note">Так ти читаєш</p>
        <h2>Тиша між рядками</h2>
        <p className="mirror-text">
          Ґанок спить, і місяць у калюжі
          <br />
          тихо їсть розсипану пітьму.
        </p>
        <div className="eco-row">
          {/* Only to be looked at: they do nothing, so the keyboard passes them by. */}
          <Button tabIndex={-1} aria-hidden="true">
            Читати
          </Button>
          <Button look="secondary" tabIndex={-1} aria-hidden="true">
            Зберегти
          </Button>
        </div>
      </article>
      <article className="mirror-card mirror-write">
        <p className="mirror-note">Так ти пишеш</p>
        <span className={sheet ? 'paper-stand' : 'mirror-blank'}>
          <span
            className={sheet ? 'paper-sample' : undefined}
            data-texture={sheet?.texture}
            style={sheet ? sheetStyle(sheet) : undefined}
          >
            <strong>Чернетка</strong>
            <p>
              Перший рядок завжди
              <br />
              найважчий.
            </p>
          </span>
        </span>
      </article>
    </section>
  );
}
