import './auth.css';

import { SkipForward } from 'lucide-react';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import { EXCERPTS } from '@/shared/content/excerpts';
import { usePrefersReducedMotion } from '@/shared/motion';
import { InkedText, letters, PenLine, schedule, timing } from '@/shared/components/Ink';

const PASSWORD_LENGTH = 10;

/** The notebook page that holds a form. */
export function AuthCard({ children }: { children: ReactNode }) {
  return <div className="auth-card">{children}</div>;
}

/** Signing in with Google may create an account, and that accepts the terms: said right here. */
export function GoogleLink({ href, children }: { href: string; children: string }) {
  return (
    <>
      <a href={href} className="auth-google">
        <span aria-hidden="true" className="auth-google-mark font-display">
          G
        </span>
        {children}
      </a>
      <p className="mt-3 text-center text-sm text-quiet">
        Продовжуючи через Google, ти приймаєш{' '}
        <Link to="/terms" target="_blank" className="underline underline-offset-4">
          умови
        </Link>{' '}
        і{' '}
        <Link to="/privacy" target="_blank" className="underline underline-offset-4">
          політику конфіденційності
        </Link>
        .
      </p>
      <p className="auth-or">або поштою</p>
    </>
  );
}

/** The form on the left, the living sheet on the right. */
export function AuthSpread({ aside, children }: { aside: ReactNode; children: ReactNode }) {
  return (
    <div className="auth-spread">
      <AuthCard>{children}</AuthCard>
      {aside}
    </div>
  );
}

/** For someone coming back: a classic excerpt inked letter by letter, as on the home page. */
export function ReturnSheet() {
  const reduced = usePrefersReducedMotion();
  const [index, setIndex] = useState(0);
  const excerpt = EXCERPTS[index % EXCERPTS.length];
  const text = excerpt?.text ?? '';
  const after = schedule(text).total + 200;

  return (
    <aside aria-label="Уривок на повернення" className="auth-aside auth-aside-after">
      <div className={`home-stage auth-stage is-shown ${reduced ? '' : 'is-animated'}`}>
        <span aria-hidden="true" className="home-stage-quote">
          «
        </span>
        <figure key={index} className="home-stage-inner">
          <blockquote className="home-stage-text auth-stage-text font-reading">
            <InkedText text={text} />
          </blockquote>
          <figcaption className="home-sign" style={timing(after)}>
            <span className="home-pen">
              — {excerpt?.author}
              <PenLine />
            </span>
          </figcaption>
        </figure>
      </div>
      <button
        type="button"
        className="home-chip mt-3"
        onClick={() => {
          setIndex((value) => value + 1);
        }}
      >
        <SkipForward aria-hidden="true" className="size-4" />
        Інший уривок
      </button>
    </aside>
  );
}

/**
 * For a newcomer: the title page of their first notebook, written as they fill in the form. It only repeats
 * what is in the fields, so it is hidden from screen readers.
 */
export function TitleSheet({
  alias,
  password,
  accepted,
}: {
  alias: string;
  password: string;
  accepted: boolean;
}) {
  const reduced = usePrefersReducedMotion();
  const name = alias.trim();
  const strength = Math.min(1, letters(password).length / PASSWORD_LENGTH);

  return (
    <aside aria-hidden="true" className="auth-aside">
      <div className={`home-stage auth-stage auth-title is-shown ${reduced ? '' : 'is-animated'}`}>
        <span className="home-stage-quote">«</span>
        <div>
          <p className="text-sm font-medium tracking-[0.18em] text-margin uppercase">Мене звати</p>
          <p className="auth-name font-display">
            <span className={`home-pen auth-pen ${name ? 'is-written' : ''}`}>
              {name ? (
                // Keyed by position, so only a newly typed letter blooms in.
                letters(name).map((char, at) => (
                  <span key={at} className="home-letter">
                    {char}
                  </span>
                ))
              ) : (
                <span className="auth-blank">твій псевдонім</span>
              )}
              <PenLine />
            </span>
          </p>
          <p className="home-stage-text auth-stage-text mt-5 font-reading">
            <InkedText text={'і це мій перший аркуш.\nДалі буде.'} />
          </p>
          <div className="auth-key">
            <span style={{ '--strength': strength } as CSSProperties} />
          </div>
          <p className="mt-2 text-sm text-quiet">
            {strength === 1 ? 'Замок надійний.' : 'Замок на зошиті: пароль замикає його.'}
          </p>
          {accepted ? <p className="auth-stamp">Прийнято</p> : null}
        </div>
      </div>
    </aside>
  );
}
