import type { components } from '@/shared/api/schema';
import { Navigate, Outlet } from 'react-router';

import { useMe } from '@/features/auth/session';

type Permission = components['schemas']['Permission'];

export function RequirePermission({ permission }: { permission: Permission }) {
  const me = useMe();
  if (me.isPending)
    return (
      <p role="status" className="text-quiet">
        Завантажуємо робочий простір…
      </p>
    );
  if (!me.data) return <Navigate to="/reader" replace />;
  if (!me.data.permissions.includes(permission)) return <Navigate to="/reader" replace />;
  return <Outlet />;
}
