import type { ReactNode } from 'react';

/**
 * The opening of a page, the same everywhere: a small rubric, a very large title and, set off to the
 * side, what the page is for and what can be done there. Renders the page's only h1.
 */
export function Masthead({
  kicker,
  title,
  titleId,
  lead,
  actions,
  children,
}: {
  kicker?: ReactNode;
  title: ReactNode;
  titleId?: string;
  lead?: ReactNode;
  actions?: ReactNode;
  /** Anything that belongs to the whole page, such as its search field. */
  children?: ReactNode;
}) {
  return (
    <header className="masthead">
      <div className="masthead-title">
        {kicker ? <p className="masthead-kicker">{kicker}</p> : null}
        <h1 id={titleId}>{title}</h1>
      </div>
      {lead || actions ? (
        <div className="masthead-aside">
          {lead ? <p className="masthead-lead">{lead}</p> : null}
          {actions ? <div className="masthead-actions">{actions}</div> : null}
        </div>
      ) : null}
      {children ? <div className="masthead-extra">{children}</div> : null}
    </header>
  );
}
