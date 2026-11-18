import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from './authStore';
import { canAccessPath, landingPathFor } from './access';

export function RequireAuth({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // A route this role has no use for (deep link, stale bookmark) bounces to its own landing page.
  if (!canAccessPath(user.role, location.pathname)) return <Navigate to={landingPathFor(user)} replace />;
  return children;
}
