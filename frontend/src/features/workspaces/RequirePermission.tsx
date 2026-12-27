import type { components } from '@/shared/api/schema';
import { Navigate, Outlet } from 'react-router';

import { useMe } from '@/features/auth/session';
import { WriteInvite } from '@/features/workspaces/WriteInvite';
import { Loader } from '@/shared/components/Loader';

type Permission = components['schemas']['Permission'];

export function RequirePermission({ permission }: { permission: Permission }) {
  const me = useMe();
  if (me.isPending) return <Loader full label="Завантажуємо робочий простір…" />;
  if (!me.data) return <Navigate to="/reader" replace />;
  if (!me.data.permissions.includes(permission) && permission === 'work.create')
    return <WriteInvite />;
  if (!me.data.permissions.includes(permission)) return <Navigate to="/reader" replace />;
  return <Outlet />;
}
