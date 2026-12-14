import { Navigate, Outlet, useLocation } from 'react-router';

import { Notice } from '@/shared/components/Notice';
import { SheetRow } from '@/shared/components/Sheet';

import { useMe } from './session';
import { Loader, Skeleton } from '@/shared/components/Loader';

/** Pages inside it are for signed-in people. Visitors are sent to sign in and brought back afterwards. */
export function RequireAuth() {
  const me = useMe();
  const location = useLocation();

  if (me.isPending) {
    return (
      <SheetRow>
        <Loader full label="Відкриваємо твій простір…" />
      </SheetRow>
    );
  }
  if (me.isError) {
    return (
      <SheetRow>
        <Notice tone="error" title={me.error.message} />
      </SheetRow>
    );
  }
  if (me.data === null) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/sign-in?${new URLSearchParams({ next }).toString()}`} replace />;
  }
  return <Outlet />;
}
