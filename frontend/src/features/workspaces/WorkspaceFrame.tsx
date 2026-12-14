import './workspace.css';

import type { ReactNode } from 'react';

/** Role workspaces get their frame from the site layout; this only sets the content width. */
export function WorkspaceFrame({ children }: { children: ReactNode }) {
  return <div className="workspace-content">{children}</div>;
}
