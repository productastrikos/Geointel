import { Routes, Route, Navigate } from 'react-router-dom';
import { Shell } from './components/layout/Shell';
import { RequireAuth } from './auth/RequireAuth';
import Login from './auth/Login';
import SituationalAwareness from './modules/situational-awareness';
import Resources from './modules/resources-assets';
import Ndrf from './modules/ndrf';
import Operations from './modules/operations-logistics';
import AfterAction from './modules/after-action-review';
import Sources from './modules/sources';
import { useAuthStore } from './auth/authStore';
import { landingPathFor } from './auth/access';

function RoleHome() {
  const user = useAuthStore((s) => s.user);
  return <Navigate to={landingPathFor(user)} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireAuth>
            <Shell />
          </RequireAuth>
        }
      >
        {/* Root and primary module routes */}
        <Route path="/" element={<RoleHome />} />
        <Route path="/situational-awareness" element={<SituationalAwareness />} />
        <Route path="/resources" element={<Resources />} />
        <Route path="/ndrf" element={<Ndrf />} />
        <Route path="/operations" element={<Operations />} />
        <Route path="/after-action" element={<Navigate to="/after-action/analytics" replace />} />
        <Route path="/after-action/:tab" element={<AfterAction />} />
        <Route path="/sources" element={<Sources />} />

        {/* Redirect old sub-routes to their flat parents — keeps deep links working */}
        <Route path="/situational-awareness/:section" element={<Navigate to="/situational-awareness" replace />} />
        <Route path="/resources/:section" element={<Navigate to="/resources" replace />} />
        <Route path="/ndrf/:section" element={<Navigate to="/ndrf" replace />} />
        <Route path="/operations/:section" element={<Navigate to="/operations" replace />} />

        <Route path="*" element={<RoleHome />} />
      </Route>
    </Routes>
  );
}
