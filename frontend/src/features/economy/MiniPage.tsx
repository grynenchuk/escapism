import './mini-page.css';

import type { CSSProperties } from 'react';

import type { Design } from './api';
import { backdrop } from './backgrounds';
import { type Look, marksFor, variablesFor } from './look';

/**
 * A page of the site in miniature, dressed in the given items. Whatever is not given stays as it is on
 * the page around it, so a style is shown in the colours the person already has.
 */
export function MiniPage({ look, title, line }: { look: Look; title: string; line: string }) {
  const mode = (look.theme?.value as { mode?: 'light' | 'dark' } | undefined)?.mode ?? 'light';
  const variables = variablesFor(look, mode);
  // A theme with one colour must not borrow the second one of the theme that is on.
  if (look.theme && !variables['--margin-2'])
    variables['--margin-2'] = variables['--margin'] ?? 'var(--margin)';
  const marks = marksFor(look, variables);
  const drawn = look.background ? backdropOf(look.background) : null;
  return (
    <span
      className="eco-preview mini-page"
      data-shape={marks['style']}
      data-set={marks['title']}
      data-faced={look.font ? '' : undefined}
      style={variables as CSSProperties}
      aria-hidden="true"
    >
      {drawn ? (
        <span
          className="mini-back"
          style={{ backgroundImage: drawn.image, backgroundSize: drawn.size }}
        />
      ) : null}
      <span className="mini-card">
        <strong>{title}</strong>
        <span className="mini-line">{line}</span>
        <span className="mini-buttons">
          <b>Читати</b>
          <i>Зберегти</i>
        </span>
      </span>
    </span>
  );
}

const backdropOf = (design: Design) => backdrop(design.value, design.preview_url);
