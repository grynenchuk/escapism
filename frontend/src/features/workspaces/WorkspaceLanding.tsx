import { Navigate } from 'react-router';

import { useMe } from '@/features/auth/session';

import { homeFor } from './home';

export function WorkspaceLanding() {
  const me = useMe();
  if (!me.data) return <Navigate to="/read" replace />;
  return <Navigate to={homeFor(me.data)} replace />;
}
