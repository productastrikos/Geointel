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
        <Route path="/" element={<Navigate to="/situational-awareness/overview" replace />} />
        <Route path="/situational-awareness" element={<Navigate to="/situational-awareness/overview" replace />} />
        <Route path="/situational-awareness/:section" element={<SituationalAwareness />} />
        <Route path="/resources" element={<Navigate to="/resources/assets" replace />} />
        <Route path="/resources/:section" element={<Resources />} />
        <Route path="/ndrf" element={<Navigate to="/ndrf/teams" replace />} />
        <Route path="/ndrf/:section" element={<Ndrf />} />
        <Route path="/operations" element={<Navigate to="/operations/plans" replace />} />
        <Route path="/operations/:section" element={<Operations />} />
        <Route path="/after-action" element={<Navigate to="/after-action/analytics" replace />} />
        <Route path="/after-action/:tab" element={<AfterAction />} />
        <Route path="/sources" element={<Sources />} />
        <Route path="*" element={<Navigate to="/situational-awareness/overview" replace />} />
      </Route>
    </Routes>
  );
}
